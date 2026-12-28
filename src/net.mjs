// Polite reading: honest name, robots.txt respected, and a site that refuses is left alone for the run.
export const UA = 'shortlisted/0.1 (personal job search reader)';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export class Refused extends Error {}
export class Disallowed extends Error {}

export async function raw(url, { timeout = 25000, ...o } = {}) {
  const res = await fetch(url, { redirect: 'manual', ...o, signal: AbortSignal.timeout(timeout), headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', ...(o.headers || {}) } });
  return { status: res.status, text: await res.text(), headers: res.headers, url };
}
function refusal(r) {
  const h = new URL(r.url).hostname;
  if (r.status === 429 || r.status === 403) throw new Refused(`HTTP ${r.status} at ${h}`);
  if (r.headers.get('x-amzn-waf-action') || (r.status === 202 && !r.text.trim())) throw new Refused('bot check at ' + h);
  if (/<title>\s*(Just a moment|Attention Required|Access Denied|Verify you are human)/i.test(r.text)) throw new Refused('bot check at ' + h);
}
const robots = new Map();
function parse(t) {
  const rules = []; let agents = [], inRules = false;
  for (let l of t.split('\n')) {
    l = l.replace(/#.*/, '').trim(); const m = l.match(/^([a-z-]+)\s*:\s*(.*)$/i); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (inRules) { agents = []; inRules = false; } agents.push(v.toLowerCase()); continue; }
    if (!['allow', 'disallow'].includes(k)) continue; inRules = true;
    if (agents.includes('*') && v) rules.push({ allow: k === 'allow', len: v.length, re: new RegExp('^' + v.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$')) });
  }
  return rules;
}
export function allowed(url) {
  const u = new URL(url);
  if (!robots.has(u.origin)) robots.set(u.origin, (async () => {
    let at = u.origin + '/robots.txt', r;
    for (let i = 0; i < 4; i++) { r = await raw(at); if (r.status < 300 || r.status >= 400) break; at = new URL(r.headers.get('location'), at).href; }
    refusal(r); if (r.status >= 500) throw new Error('robots.txt ' + r.status);
    return r.status === 200 && !/^\s*</.test(r.text) ? parse(r.text) : [];
  })());
  return robots.get(u.origin).then((rules) => {
    let best = null; const p = u.pathname + u.search;
    for (const r of rules) if (r.re.test(p) && (!best || r.len > best.len || (r.len === best.len && r.allow))) best = r;
    return !best || best.allow;
  });
}
// GET with redirects. Pages check robots.txt; public feeds meant for programs pass api:true.
export async function get(url, { api = false, ...o } = {}) {
  let u = url; const jar = new Map();
  for (let i = 0; i < 6; i++) {
    if (!/^https?:$/.test(new URL(u).protocol)) throw new Error('not a web address');
    if (!api && !(await allowed(u))) throw new Disallowed('robots.txt disallows ' + new URL(u).hostname);
    const cookie = [...jar].map(([k, v]) => k + '=' + v).join('; ');
    const r = await raw(u, { ...o, headers: { ...(o.headers || {}), ...(cookie ? { cookie } : {}) } });
    refusal(r); if (r.status < 300 || r.status >= 400) return r;
    for (const c of r.headers.getSetCookie?.() || []) { const kv = c.split(';')[0], e = kv.indexOf('='); jar.set(kv.slice(0, e), kv.slice(e + 1)); }
    const to = r.headers.get('location'); if (!to) return r; u = new URL(to, u).href;
  }
  return { status: 599, text: '', url: u, headers: new Headers() };
}
export async function json(url, o = {}) {
  const r = await get(url, { api: true, ...o, headers: { accept: 'application/json', ...(o.headers || {}) } });
  return { status: r.status, data: r.status === 200 ? JSON.parse(r.text) : null };
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', bull: '•', hellip: '…', eacute: 'é', egrave: 'è', agrave: 'à', trade: '™', reg: '®', copy: '©', middot: '·' };
export const decode = (s) => String(s ?? '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n <= 0x10ffff ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
export function strip(html) {
  let s = String(html || ''); if (!/<[a-z!/]/i.test(s) && /&lt;[a-z/]/i.test(s)) s = decode(s);
  s = s.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<li\b[^>]*>/gi, '\n- ').replace(/<(br|\/p|\/div|\/h\d|\/ul|\/ol|\/tr|\/section|h\d|p)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '');
  return decode(s).replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/- \n+/g, '- ').replace(/\n{3,}/g, '\n\n').trim();
}
// Runs jobs with a limit per host and a pause between calls to it. A host that refuses is skipped from then on.
export async function pool(items, urlOf, work, { size = 16, per = 2, gap = 700, until = Infinity, fast = /greenhouse\.io|ashbyhq\.com|lever\.co|smartrecruiters\.com/ } = {}) {
  const q = [...items], busy = {}, last = {}, bad = {}, rest = {}; let done = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (q.length && Date.now() < until) {
      const k = q.findIndex((x) => { const h = host(urlOf(x)), f = fast.test(h); const w = h === 'myworkday'; return Date.now() > (rest[h] || 0) && (busy[h] || 0) < (f ? 5 : w ? 1 : per) && Date.now() - (last[h] || 0) > (f ? 100 : w ? 1500 : gap); });
      if (k < 0) { await sleep(60); continue; }
      const x = q.splice(k, 1)[0], h = host(urlOf(x)); if (bad[h] >= 2) { await work(x, new Refused('site refused earlier')); continue; }
      busy[h] = (busy[h] || 0) + 1; last[h] = Date.now();
      try { await work(x); done++; } catch (e) { // Too many requests means slow down: wait a minute once, then leave the site alone.
        if (e instanceof Refused) { bad[h] = (bad[h] || 0) + 1; if (/HTTP 429/.test(e.message) && bad[h] < 2) { rest[h] = Date.now() + 60000; q.push(x); continue; } } await work(x, e); } finally { busy[h]--; }
    }
  }));
  return { done, left: q, refused: Object.keys(bad).filter((h) => bad[h] >= 2) };
}
const host = (u) => { const h = new URL(u).hostname; if (/myworkday/.test(h)) return 'myworkday'; return /greenhouse|icims|oraclecloud|eightfold|bamboohr/.test(h) && !/greenhouse/.test(h) ? h : h.split('.').slice(-2).join('.'); };
