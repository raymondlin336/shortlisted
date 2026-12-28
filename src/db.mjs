import { DatabaseSync } from 'node:sqlite';
import zlib from 'node:zlib';
import { at, ensureHome, today } from './home.mjs';

let db;
export function open() {
  if (db) return db;
  ensureHome();
  db = new DatabaseSync(at('desk.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=8000; PRAGMA synchronous=NORMAL;
  CREATE TABLE IF NOT EXISTS docs(col TEXT, id TEXT, data TEXT NOT NULL, touched INTEGER DEFAULT 0, updated TEXT, PRIMARY KEY(col,id));
  CREATE TABLE IF NOT EXISTS roles(id TEXT PRIMARY KEY, url TEXT, key TEXT, state TEXT, reason TEXT DEFAULT '', batch TEXT, data TEXT NOT NULL, first_seen TEXT, updated TEXT);
  CREATE INDEX IF NOT EXISTS roles_url ON roles(url); CREATE INDEX IF NOT EXISTS roles_key ON roles(key); CREATE INDEX IF NOT EXISTS roles_state ON roles(state);
  CREATE TABLE IF NOT EXISTS postings(url TEXT PRIMARY KEY, st TEXT, title TEXT, txt BLOB, pay TEXT, deadline TEXT, fetched TEXT);
  CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, at TEXT, ids TEXT, taken TEXT);
  CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY, batch TEXT, started TEXT, finished TEXT, state TEXT, info TEXT);
  CREATE TABLE IF NOT EXISTS links(short TEXT PRIMARY KEY, url TEXT);
  CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`);
  return db;
}
export const all = (sql, ...p) => open().prepare(sql).all(...p);
export const one = (sql, ...p) => open().prepare(sql).get(...p);
export const run = (sql, ...p) => open().prepare(sql).run(...p);
let depth = 0;
export function tx(fn) {
  if (depth) return fn();
  open().exec('BEGIN IMMEDIATE'); depth++;
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } finally { depth--; }
}

// Page documents: applications, preferences and notes.
export const COLS = ['applications', 'preferences', 'notes'];
const check = (c) => { if (!COLS.includes(c)) throw new Error('Unknown collection ' + c); };
export const listDocs = (c) => (check(c), all('SELECT id,data FROM docs WHERE col=?', c).map((r) => ({ ...JSON.parse(r.data), id: r.id })));
export const getDoc = (c, id) => { check(c); const r = one('SELECT data FROM docs WHERE col=? AND id=?', c, id); return r ? { ...JSON.parse(r.data), id } : null; };
export function setDoc(c, id, data, { touched = 1 } = {}) {
  check(c); const { id: _, ...d } = data;
  run('INSERT INTO docs VALUES(?,?,?,?,?) ON CONFLICT(col,id) DO UPDATE SET data=excluded.data,touched=excluded.touched,updated=excluded.updated', c, id, JSON.stringify(d), touched, new Date().toISOString());
  return { ...d, id };
}
export function patchDoc(c, id, patch) {
  return tx(() => { const old = getDoc(c, id); if (!old) throw new Error(`No ${c} entry with id ${id}`); return setDoc(c, id, { ...old, ...patch }); });
}
export const deleteDoc = (c, id) => (check(c), run('DELETE FROM docs WHERE col=? AND id=?', c, id));
export const event = (text, source = 'Claude') => ({ date: today(), text, source });
// Changes whenever any process writes, so the page can poll one cheap number.
export const version = () => { const r = one('SELECT count(*) n, max(updated) u FROM docs'); return r.n + '|' + (r.u || ''); };

export const getMeta = (k) => one('SELECT v FROM meta WHERE k=?', k)?.v;
export const setMeta = (k, v) => run('INSERT INTO meta VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, String(v));

export function savePosting(url, p) {
  run('INSERT OR REPLACE INTO postings VALUES(?,?,?,?,?,?,?)', url, p.st || '', p.title || '', p.txt ? zlib.deflateSync(p.txt) : null, String(p.pay || ''), p.end || '', p.at || new Date().toISOString());
}
export function getPosting(url) {
  const r = one('SELECT * FROM postings WHERE url=?', url);
  return r ? { st: r.st, title: r.title, txt: r.txt ? zlib.inflateSync(r.txt).toString('utf8') : '', pay: r.pay, end: r.deadline, at: r.fetched } : null;
}

export function saveRole(r) {
  const now = new Date().toISOString();
  run(`INSERT INTO roles VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET url=excluded.url,key=excluded.key,state=excluded.state,reason=excluded.reason,data=excluded.data,updated=excluded.updated`,
    r.id, r.url, r.key || '', r.state || 'open', r.reason || '', r.batch || '', JSON.stringify(r), today(), now);
}
export const roleOf = (row) => (row ? { ...JSON.parse(row.data), state: row.state, reason: row.reason, batch: row.batch } : null);
export const getRole = (id) => roleOf(one('SELECT * FROM roles WHERE id=?', id));
export const openRoles = () => all("SELECT * FROM roles WHERE state='open'").map(roleOf);
export function setRoleState(id, state, reason = '') { run('UPDATE roles SET state=?,reason=?,updated=? WHERE id=?', state, reason, new Date().toISOString(), id); }

export function takeRequests(mark = true) {
  return tx(() => { const L = all('SELECT * FROM requests WHERE taken IS NULL ORDER BY id'); if (mark && L.length) run('UPDATE requests SET taken=? WHERE taken IS NULL', new Date().toISOString()); return L.map((r) => ({ at: r.at, ids: JSON.parse(r.ids) })); });
}
export const addRequest = (ids) => run('INSERT INTO requests(at,ids) VALUES(?,?)', new Date().toISOString(), JSON.stringify(ids));
