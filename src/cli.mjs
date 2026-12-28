#!/usr/bin/env node
// Command line entry: page, search, watch, recheck, import, status.
import * as D from './db.mjs';
import { sleep } from './net.mjs';

const [cmd, ...a] = process.argv.slice(2), flag = (n) => { const i = a.indexOf('--' + n); return i < 0 ? undefined : a[i + 1] ?? true; };
const say = (x) => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 1));
const C = {
  async page() { const { startPage } = await import('./page.mjs'); const r = await startPage(); say(r.url + (r.mine ? '' : ' (already running)')); if (r.mine) await new Promise(() => {}); },
  async search() { const { search } = await import('./search.mjs'); const only = flag('only'); say(await search({ minutes: +(flag('minutes') || 20), only: only && String(only).split(','), boards: !a.includes('--no-boards'), log: (t) => console.error(t) })); process.exit(0); },
  // Ends as soon as Open and fill or Check now is pressed on the page, so a background run of this can wake Claude.
  async watch() { const until = Date.now() + +(flag('minutes') || 240) * 60000; while (Date.now() < until) { D.setMeta('listening', Date.now()); const L = D.takeRequests(false); if (L.length) return say(`Open and fill was pressed on the page for ${new Set(L.flatMap((r) => r.ids)).size} role(s). Call the take_requests tool now.`); if (D.getMeta('mailAsked')) return say('An email check was requested on the page. Follow the replies guide now.'); await sleep(1500); } say('No request arrived.'); },
  async recheck() { const { recheck } = await import('./search.mjs'); say(recheck()); },
  async import() {
    const I = await import('./import.mjs');
    for (const c of D.COLS) if (flag(c)) say([c, I.importDocs(c, flag(c))]);
    if (flag('files')) say(['files', I.importFiles(String(flag('files')).split(';'))]);
    if (flag('texts')) for (const d of String(flag('texts')).split(';')) say(['texts', I.importTexts(d)]);
    if (flag('jobs')) say(['roles', I.importRoles(flag('jobs'), flag('sources'))]);
  },
  async status() { const { lastRun } = await import('./search.mjs'); say({ roles: D.all('SELECT state,count(*) n FROM roles GROUP BY state'), docs: D.all('SELECT col,count(*) n FROM docs GROUP BY col'), lastSearch: lastRun() }); },
};
if (!C[cmd]) say('Usage: shortlisted page | search [--minutes 20] [--only name,name] [--no-boards] | watch | recheck | status | import --jobs f --sources f --applications f --preferences f --notes f --files dir;dir --texts dir'); else await C[cmd]();
