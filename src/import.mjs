// Brings in data from the earlier claude.ai page. Safe to run again: entries changed here since are kept.
import fs from 'node:fs';
import path from 'node:path';
import * as D from './db.mjs';
import { roleKey } from './classify.mjs';
import { norm } from './places.mjs';
import { filePath, storeFile } from './files.mjs';

// Reads one JSON document per line, as the page's database export gives them.
export function docsFrom(file) {
  const out = []; for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const i = l.indexOf('{"'); if (i < 0) continue; try { const d = JSON.parse(l.slice(i)); if (d.id && d.data) out.push([d.id, d.data]); } catch {} } return out;
}
export function importDocs(col, file) {
  let added = 0, kept = 0, removed = 0; const L = docsFrom(file), ids = new Set(L.map(([id]) => id)); if (!L.length) throw new Error('No entries found in ' + file);
  D.tx(() => { for (const { id } of D.all('SELECT id FROM docs WHERE col=? AND touched=0', col)) if (!ids.has(id)) { D.deleteDoc(col, id); removed++; }
    for (const [id, data] of L) { const old = D.one('SELECT touched FROM docs WHERE col=? AND id=?', col, id); if (old?.touched) { kept++; continue; } D.setDoc(col, id, col === 'applications' ? settle(data) : data, { touched: 0 }); added++; } }); return { added, kept, removed };
}
// A request made on the old page means nothing here, so those roles go back to where they were.
const settle = (d) => (d.sent || /^Claude/.test(d.nextStep || '') ? { ...d, sent: '', before: '', nextStep: d.before || (/^Claude/.test(d.nextStep || '') ? 'Not started. Press Open and fill when you are ready.' : d.nextStep) } : d);
// The files behind the Documents preferences, found by name in the given folders.
export function importFiles(dirs) {
  const out = { copied: [], missing: [] };
  for (const p of D.listDocs('preferences')) if (p.file && !filePath(p.file.id)) { const f = dirs.map((d) => path.join(d, path.basename(p.file.name))).find((x) => fs.existsSync(x) && fs.statSync(x).size === p.file.size); if (f) { storeFile(fs.readFileSync(f), p.file.name, p.file.id); out.copied.push(p.file.name); } else out.missing.push(p.file.name); }
  return out;
}
export function importRoles(file, sources) {
  const L = JSON.parse(fs.readFileSync(file, 'utf8')); let n = 0;
  D.tx(() => { for (const j of L) { if (D.one('SELECT 1 FROM roles WHERE id=?', j[0])) continue; n++;
    D.saveRole({ id: j[0], key: roleKey(j[1], j[2]), co: j[1], role: j[2], url: j[3], loc: j[4], reg: j[5], full: j[6], tier: j[7], sp: j[8], hard: j[9], soft: j[10], pay: j[11], end: j[12], have: j[13], score: j[14], lvl: j[15], miss: j[16], cuts: j[17], posted: j[18], batch: j[19] || '', places: j[20] || [], read: j[10].some((t) => /^Posting not read/.test(t)) ? 0 : 1, src: { term: '', cat: '', deg: [], sp: '', src: 'import' }, state: 'open' }); } });
  if (sources && fs.existsSync(sources)) D.setMeta('saved', fs.readFileSync(sources, 'utf8'));
  return { added: n, total: L.length };
}
// Posting text saved by the earlier sweep, so nothing has to be read twice.
export function importTexts(dir) {
  let n = 0; const put = (u, p) => { const k = norm(u); if (!k || !p || D.one('SELECT 1 FROM postings WHERE url=? AND txt IS NOT NULL', k)) return; D.savePosting(k, p); n++; };
  D.tx(() => { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f);
    if (/^text-.*\.json$/.test(f)) for (const [u, d] of Object.entries(JSON.parse(fs.readFileSync(p, 'utf8')))) if (/^https?:/.test(u) && d && typeof d === 'object') put(u, d);
    if (f === 'results.jsonl') for (const l of fs.readFileSync(p, 'utf8').split('\n')) { try { const d = JSON.parse(l); put(d.url, { ...d, end: d.deadline }); } catch {} }
    if (f === 'redir.json') for (const [a, b] of Object.entries(JSON.parse(fs.readFileSync(p, 'utf8')))) D.run('INSERT OR IGNORE INTO links VALUES(?,?)', a, b);
    if (f === 'dropped.json') for (const [why, L] of Object.entries(JSON.parse(fs.readFileSync(p, 'utf8')))) L.forEach(([co, role, w, url], i) => { const id = 'x' + why.slice(0, 3) + i; if (!D.one('SELECT 1 FROM roles WHERE id=? OR url=?', id, norm(url))) D.saveRole({ id, key: roleKey(co, role), co, role, url: norm(url), places: [], state: why === 'closed' ? 'closed' : 'dropped', reason: why === 'same job twice' ? 'duplicate' : why + ': ' + w }); });
  } }); return { texts: n };
}
