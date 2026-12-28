// One search: collect listings, keep the new ones, read each posting, sort it, and notice closed roles.
import * as D from './db.mjs';
import { settings, monday } from './home.mjs';
import { sources, boardTokens, readBoard } from './collect.mjs';
import { region, unrelated, norm } from './places.mjs';
import { classify, reclassify, early, roleKey } from './classify.mjs';
import { readPosting } from './read.mjs';
import { pool, raw } from './net.mjs';
import { setPerson } from './rules.mjs';

// The timer must keep the program alive: otherwise it can end early while a slow site is still answering.
const limit = (p, ms) => { let t; return Promise.race([p, new Promise((_, r) => { t = setTimeout(() => r(new Error('time limit')), ms); })]).finally(() => clearTimeout(t)); };
const digits = (x) => { const co = x.co.toLowerCase().replace(/[^a-z]/g, '').slice(0, 6); return (x.url.split('?cid=')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{20,}|[0-9a-f]{24,}/gi, '').match(/\d{6,}/g) || []).filter((i) => i !== '19000101' && !/^20(2[4-9])(0\d|1[0-2])$/.test(i)).map((i) => co + i); };

export async function search({ minutes = 20, only, boards = true, log = () => {} } = {}) {
  const s = settings(), me = setPerson(s), t0 = Date.now(), until = t0 + minutes * 60000;
  const cur = D.one("SELECT * FROM runs WHERE state='running' ORDER BY id DESC LIMIT 1");
  if (cur && alive(cur)) throw new Error('A search is already running.');
  const first = !D.one('SELECT 1 FROM roles LIMIT 1'), batch = first ? '' : monday();
  const id = D.run("INSERT INTO runs(batch,started,state,info) VALUES(?,?,'running',?)", batch, new Date().toISOString(), JSON.stringify({ pid: process.pid, step: 'Reading job lists' })).lastInsertRowid;
  const info = { pid: process.pid, step: '', sources: {}, failed: {}, leftOut: {}, added: 0, dropped: {}, closed: 0, unread: 0, refused: [] };
  const step = (t) => { info.step = t; D.run('UPDATE runs SET info=? WHERE id=?', JSON.stringify(info), id); log(t); };
  const no = (k) => { info.leftOut[k] = (info.leftOut[k] || 0) + 1; };
  try {
    // 1. Lists and boards
    const S = Object.entries(sources(s)).filter(([k]) => !only || only.some((o) => k.toLowerCase().includes(o.toLowerCase()))), found = [], off = new Set();
    await Promise.all(S.map(async ([k, f]) => { try { const r = await limit(f(), 90000); info.sources[k] = r.out.length; found.push(...r.out); for (const u of r.off || []) off.add(u); } catch (e) { info.failed[k] = String(e.message).slice(0, 120); } }));
    // 2. What is already known
    const byUrl = new Map(), byKey = new Map(), byNum = new Map(), rows = D.all('SELECT id,url,key,state,data FROM roles');
    const know = (r) => { byUrl.set(norm(r.url), r.id); for (const p of r.places || []) if (/^https:/.test(p)) byUrl.set(norm(p), r.id); byKey.set(r.key || roleKey(r.co, r.role), r.id); for (const n of digits(r)) byNum.set(n, r.id); };
    for (const r of rows) { const d = JSON.parse(r.data); know({ ...d, url: r.url, key: r.key }); }
    for (const a of D.listDocs('applications')) know({ id: a.id, url: a.url || '', co: a.company || '', role: (a.role || '').replace(/^Full-time: /, ''), places: [] });
    const companies = new Map(); for (const r of rows) { const d = JSON.parse(r.data); for (const u of [r.url, ...(d.places || [])]) if (/^https:/.test(u)) for (const t of boardTokens([u])) companies.set(t.join(':').toLowerCase(), [t, d.co]); }
    if (boards && companies.size) {
      step(`Reading ${companies.size} company boards`); const live = new Set(), readTokens = new Set();
      await pool([...companies.values()], ([[k]]) => ({ ashby: 'https://api.ashbyhq.com', lever: 'https://api.lever.co', greenhouse: 'https://boards-api.greenhouse.io' })[k], async ([t, co], err) => { if (err) return; const b = await readBoard(t, co); if (!b) return; readTokens.add(t.join(':').toLowerCase()); b.live.forEach((u) => live.add(norm(u))); found.push(...b.out); info.sources['Company boards'] = (info.sources['Company boards'] || 0) + b.out.length; }, { until: Math.min(until, Date.now() + 240000), size: 12 });
      for (const r of rows) if (r.state === 'open') { const u = norm(r.url), [t] = boardTokens([r.url]); if (t && !/gh_jid|embed/.test(r.url) && readTokens.has(t.join(':').toLowerCase()) && !live.has(u)) off.add(r.url); }
    }
    // 3. New listings only
    const shorts = [...new Set(found.filter((x) => /go\.vansh\.nyc/.test(x.url)).map((x) => x.url))].filter((u) => !D.one('SELECT 1 FROM links WHERE short=?', u)); let bad = 0;
    if (shorts.length) { step(`Following ${shorts.length} short links`); await pool(shorts, (u) => u, async (u, err) => { if (err || bad > 30) return; const r = await raw(u, { timeout: 12000 }), l = r.headers.get('location'); if (l) D.run('INSERT OR REPLACE INTO links VALUES(?,?)', u, l); else bad++; }, { size: 8, per: 6, gap: 120, until }); }
    const fresh = new Map(), touched = new Map();
    for (const x of found) {
      const sid = x.sid || ''; x.url = norm(D.one('SELECT url FROM links WHERE short=?', x.url)?.url || x.url); if (!/^https:\/\/[^/]+\.[^/]+/.test(x.url) || !x.role) { no('no link'); continue; }
      if (/<|>/.test(x.role)) x.role = x.role.replace(/<[^>]*>/g, ''); x.role = x.role.replace(/\s+/g, ' ').trim().slice(0, 160); x.co = String(x.co || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      const places = [sid].filter(Boolean), k = roleKey(x.co, x.role), hit = byUrl.get(x.url) || (x.co && byKey.get(k)) || digits(x).map((n) => byNum.get(n)).find(Boolean);
      if (hit) { no('already known'); const f = fresh.get(hit); const P = f ? f.places : touched.get(hit) || touched.set(hit, []).get(hit); for (const p of [...places, x.url]) if (!P.includes(p) && p !== f?.url) P.push(p); if (f && !f.sp) f.sp = x.sp; continue; }
      const w = region(x.loc), why = !w.ok || (w.reg === 'Not stated' && !region(x.role).ok) ? 'outside North America' : unrelated(x.role, x.cat) || (!s.kinds.includes(x.kind) ? 'kind not wanted' : '') || (early(x.term || x.role, s) || (x.kind === 'Internship' && new RegExp(`\\b(${s.searchYear - 2}|${s.searchYear - 1})\\b`).test(x.role) && !new RegExp(s.searchYear).test(x.role)) ? 'starts too early' : '') || (w.reg !== 'Not stated' && !w.reg.split(', ').some((c) => s.countries.includes(c)) ? 'country not wanted' : '');
      if (why) { no(why); continue; }
      const n = { term: '', cat: '', deg: [], sp: '', d: 0, ...x, reg: w.reg, places, id: 'n' + fresh.size }; fresh.set(n.id, n); know({ ...n, key: k });
    }
    // 4. Read and sort them
    const L = [...fresh.values()], again = D.openRoles().filter((r) => !r.read && r.src && /^https:/.test(r.url)).sort((a, b) => a.tier - b.tier || b.score - a.score).slice(0, 400).map((r) => ({ url: r.url, old: r })); step(`Reading ${L.length} new postings`); let n = 0; const texts = new Map();
    const res = await pool([...L, ...again], (x) => x.url, async (x, err) => {
      if (err) { if (!x.old) info.unread++; return; } const known = D.getPosting(x.url); const p = known?.txt ? known : await limit(readPosting(x.url), 45000);
      if (!x.old) texts.set(x.id, p); else if (p.txt || /^gone|^closed/.test(p.st)) texts.set(x.old.id, p); D.savePosting(x.url, p); if (++n % 50 === 0) step(`Read ${n} of ${L.length} new postings`);
    }, { size: 24, until: until - 60000 });
    info.refused = res.refused; info.unread += res.left.filter((x) => !x.old).length;
    const refuse = {}; const out = [];
    for (const x of L) { const { id: _, sid, abroad, ...y } = x, at = texts.get(x.id)?.loc; if (y.reg === 'Not stated' && at) { const w = region(at); y.reg = w.reg; if (!y.loc) y.loc = at.slice(0, 120); if (!w.ok) { out.push([y, { state: 'dropped', reason: 'outside North America' }]); continue; } }
      if (abroad && y.reg === 'Not stated') { out.push([y, { state: 'dropped', reason: 'no location on an international list' }]); continue; }
      const r = classify(y, texts.get(x.id) || {}, me); const co = x.co.toLowerCase(); if (r.state === 'dropped' && !/label on a job list/.test(r.reason) && /^(no sponsorship|citizens)/.test(r.reason)) (refuse[co] ??= [0, 0])[0]++; else if (r.role?.read && r.role.sp) (refuse[co] ??= [0, 0])[1]++; out.push([y, r]); }
    D.tx(() => { for (const [x, r] of out) {
      if (r.state !== 'open') { const k = r.reason.split(':')[0]; info.dropped[k] = (info.dropped[k] || 0) + 1; const one = classify({ ...x, sp: '' }, {}, me).role || { co: x.co, role: x.role, places: x.places, key: roleKey(x.co, x.role) }; D.saveRole({ ...one, id: one.id || 'd' + D.one('SELECT count(*) n FROM roles').n, url: x.url, state: r.state, reason: r.reason, batch }); continue; }
      const q = refuse[x.co.toLowerCase()]; if (!r.role.read && r.role.sp && q && q[0] >= 2 && q[0] > q[1]) { r.role.soft.push('Other postings at this company refuse sponsorship'); r.role.score -= 25; }
      if (!D.one('SELECT 1 FROM roles WHERE id=?', r.role.id)) info.added++; D.saveRole({ ...r.role, state: 'open', batch });
    }
    info.readLater = 0; for (const { old } of again) { const p = texts.get(old.id); if (!p) continue; info.readLater++; const c = reclassify(old, p, me); if (c.state !== 'open') D.setRoleState(old.id, c.state, c.reason); else D.saveRole({ ...old, ...c.role, ...(old.rated ? { tier: old.tier, lvl: old.lvl } : {}), id: old.id, places: old.places, why: old.why, batch: old.batch }); }
    for (const [id, P] of touched) { const r = D.getRole(id); if (!r) continue; const have = new Set([norm(r.url), ...(r.places || [])]); const add = P.filter((p) => !have.has(p)); if (add.length) D.saveRole({ ...r, places: [...(r.places || []), ...add].slice(0, 14) }); } });
    // 5. Closed roles: a list or board stopped showing them, so check the posting itself
    const shut = new Set([...off].map((u) => norm(D.one('SELECT url FROM links WHERE short=?', u)?.url || u))); const maybe = [];
    for (const r of D.openRoles()) if (shut.has(norm(r.url))) maybe.push({ id: r.id, url: r.url });
    for (const a of D.listDocs('applications')) if (['To review', 'Approved'].includes(a.status) && /^https:/.test(a.url || '')) maybe.push({ id: a.id, url: a.url, app: 1 });
    step(`Checking ${maybe.length} postings that may have closed`); info.closedApplications = [];
    await pool(maybe, (x) => x.url, async (x, err) => { if (err) return; const p = await limit(readPosting(x.url), 30000); if (!/^gone(?!\?)|^closed/.test(p.st)) return;
      if (!x.app) { D.setRoleState(x.id, 'closed', p.st); info.closed++; return; } const a = D.getDoc('applications', x.id); info.closedApplications.push(a.company + ': ' + a.role); if (a.status === 'To review') D.patchDoc('applications', x.id, { status: 'Closed', events: [...(a.events || []), D.event('The posting has closed')] }); else D.patchDoc('applications', x.id, { nextStep: 'The posting looks closed. Check it before spending more time.', events: [...(a.events || []), D.event('The posting looks closed')] }); }, { until });
    info.step = 'Done'; info.seconds = Math.round((Date.now() - t0) / 1000);
    D.run("UPDATE runs SET state='done',finished=?,info=? WHERE id=?", new Date().toISOString(), JSON.stringify(info), id); return info;
  } catch (e) { info.error = String(e.message); D.run("UPDATE runs SET state='failed',finished=?,info=? WHERE id=?", new Date().toISOString(), JSON.stringify(info), id); throw e; }
}
function alive(r) { try { process.kill(JSON.parse(r.info).pid, 0); return Date.now() - Date.parse(r.started) < 3600e3; } catch { return false; } }
export function lastRun() { const r = D.one('SELECT * FROM runs ORDER BY id DESC LIMIT 1'); if (!r) return null; const state = r.state === 'running' && !alive(r) ? 'stopped before finishing' : r.state; return { batch: r.batch, started: r.started, finished: r.finished, state, ...JSON.parse(r.info || '{}'), pid: undefined }; }
// Applies the rules again to every stored role, for example after a change to settings.
export function recheck() {
  const me = setPerson(settings()); let n = 0, changed = 0; const now = { open: 0, dropped: 0 };
  D.tx(() => { for (const row of D.all("SELECT * FROM roles WHERE state IN ('open','dropped')")) { const r = D.roleOf(row); const p = D.getPosting(r.url); if (!p?.txt || r.reason === 'duplicate' || !r.src) continue; n++; const c = reclassify(r, p, me); if (c.state === 'closed') continue;
    const next = c.state === 'open' ? { ...r, ...c.role, ...(r.rated ? { tier: r.tier, lvl: r.lvl } : {}), id: r.id, places: r.places, why: r.why, state: 'open', reason: '' } : { ...r, state: 'dropped', reason: c.reason }; if (JSON.stringify(next) !== JSON.stringify(r)) { changed++; D.saveRole(next); } now[c.state]++; } });
  return { checked: n, changed, ...now };
}
