// The review page, served only to this computer.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import * as D from './db.mjs';
import { ROOT, settings } from './home.mjs';
import { askMail, mailState } from './mail.mjs';
import { deleteFile, filePath, storeFile, TYPES as FILES } from './files.mjs';

const WEB = path.join(ROOT, 'web'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
export const pageUrl = () => `http://127.0.0.1:${settings().port}/`;
export const tuple = (r) => [r.id, r.co, r.role, r.url, r.loc, r.reg, r.full, r.tier, r.sp, r.hard, r.soft, r.pay, r.end, r.have, r.score, r.lvl, r.miss, r.cuts, r.posted, r.batch || '', r.places || [], r.why || ''];
const rolesVersion = () => D.getMeta('rolesVersion') || D.one("SELECT max(id) i FROM runs WHERE state='done'").i || 0;
const listening = () => Date.now() - +(D.getMeta('listening') || 0) < 6000;
function body(q) { return new Promise((ok, no) => { let b = ''; q.on('data', (c) => { b += c; if (b.length > 2e6) { no(new Error('too large')); q.destroy(); } }); q.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch (e) { no(e); } }); q.on('error', no); }); }

function bytes(q, max) { return new Promise((ok, no) => { const L = []; let n = 0; q.on('data', (c) => { n += c.length; if (n > max) { no(new Error('That file is too large')); q.destroy(); } else L.push(c); }); q.on('end', () => ok(Buffer.concat(L))); q.on('error', no); }); }

async function handle(q, r, port) {
  const send = (code, x, type = 'application/json') => { r.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" }); r.end(typeof x === 'string' || Buffer.isBuffer(x) ? x : JSON.stringify(x)); };
  // Other websites open in the same browser must not be able to read or change anything here.
  const hosts = [`127.0.0.1:${port}`, `localhost:${port}`]; if (!hosts.includes(q.headers.host)) return send(403, { error: 'wrong host' });
  if (q.headers.origin && !hosts.some((h) => q.headers.origin === 'http://' + h)) return send(403, { error: 'wrong origin' });
  if (['cross-site', 'same-site'].includes(q.headers['sec-fetch-site']) && q.headers['sec-fetch-mode'] !== 'navigate') return send(403, { error: 'wrong origin' });
  const p = new URL(q.url, 'http://x').pathname;
  if (q.method === 'GET') {
    if (p === '/' || p === '/bridge.js') { const f = p === '/' ? 'index.html' : 'bridge.js'; return send(200, fs.readFileSync(path.join(WEB, f)), TYPES[path.extname(f)]); }
    if (p === '/jobs.json') return send(200, D.openRoles().map(tuple));
    if (p === '/sources.json') return send(200, D.getMeta('saved') || '{}');
    if (p === '/api/version') return send(200, { app: 'shortlisted', v: D.version(), roles: String(rolesVersion()), listening: listening(), mail: mailState() });
    if (p.startsWith('/file/')) { const f = filePath(p.slice(6)); if (!f) return send(404, { error: 'not found' }); const e = path.extname(f).slice(1), name = D.listDocs('preferences').find((x) => x.file?.id === p.slice(6))?.file.name || path.basename(f); r.writeHead(200, { 'content-type': FILES[e] || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', 'content-disposition': `${/^docx?$/.test(e) ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(name)}` }); return r.end(fs.readFileSync(f)); }
    if (p.startsWith('/api/docs/')) return send(200, D.listDocs(p.slice(10)));
  }
  if (q.method === 'POST') {
    // The extra header makes a browser ask first when another site tries this, and that is refused.
    if (p === '/api/file') { if (!q.headers['x-file-name']) return send(415, { error: 'file name missing' }); return send(200, storeFile(await bytes(q, 33e6), decodeURIComponent(q.headers['x-file-name']))); }
    if (!/^application\/json/.test(q.headers['content-type'] || '')) return send(415, { error: 'JSON only' });
    const b = await body(q);
    if (p === '/api/write') { const id = b.id || randomUUID(); if (b.op === 'delete') D.deleteDoc(b.col, id); else if (b.op === 'update') D.patchDoc(b.col, id, b.data); else D.setDoc(b.col, id, b.data); return send(200, { id }); }
    if (p === '/api/file-delete') { deleteFile(b.id); return send(200, { ok: 1 }); }
    if (p === '/api/mail') { askMail(); return send(200, { ok: 1 }); }
    if (p === '/api/request') { const ids = (b.ids || []).filter((i) => typeof i === 'string').slice(0, 500); if (ids.length) D.addRequest(ids); return send(200, { ok: 1 }); }
  }
  send(404, { error: 'not found' });
}
// Several Claude sessions can run at once; the first one serves the page and the others share it.
export async function startPage() {
  const { port } = settings(), url = pageUrl(); D.open();
  const srv = http.createServer((q, r) => handle(q, r, port).catch((e) => { try { r.writeHead(400, { 'content-type': 'application/json' }); r.end(JSON.stringify({ error: e.message })); } catch {} }));
  return new Promise((ok, no) => {
    srv.once('error', async (e) => { if (e.code !== 'EADDRINUSE') return no(e); try { const j = await (await fetch(url + 'api/version')).json(); if (j.app === 'shortlisted') return ok({ url, mine: false }); } catch {} no(new Error(`Port ${port} is used by another program. Change "port" in settings.`)); });
    srv.listen(port, '127.0.0.1', () => ok({ url, mine: true, close: () => srv.close() }));
  });
}
