// Gathers listings from public job lists and boards. Each source fails on its own without stopping the rest.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { get, json, strip, decode, sleep } from './net.mjs';
import { isIntern, EARLY } from './places.mjs';
import { early } from './classify.mjs';
import { board } from './read.mjs';

const GH = 'https://raw.githubusercontent.com/', text = async (u) => { const r = await get(u, { api: true, timeout: 50000 }); if (r.status !== 200) throw new Error('HTTP ' + r.status); return r.text; };
const kindOf = (t) => (isIntern(t) ? 'Internship' : 'Full-time');
const RECENT = 240 * 86400;

export function sources(s) {
  const Y = s.searchYear, now = Date.now() / 1000;
  // Shared "listings.json" format: also reports links its keepers marked inactive.
  const listings = (src, repo, intern) => async () => {
    const L = JSON.parse(await text(GH + repo + '/dev/.github/scripts/listings.json')), out = [], off = [];
    for (const x of L) {
      if (!x.url || !x.title) continue; if (!x.active || x.is_visible === false) { off.push(x.url); continue; }
      const terms = (x.terms || []).filter((t) => t !== 'N/A').join(', ') || (x.season ? `${x.season} ${Y}` : '');
      if (terms && early(terms, s)) continue; if (!x.terms && x.date_posted < now - RECENT) continue;
      out.push({ co: x.company_name, role: x.title, url: x.url, loc: (x.locations || []).join('; '), term: terms, cat: x.category || '', deg: x.degrees || [], sp: x.sponsorship || '', kind: intern ? 'Internship' : kindOf(x.title), d: x.date_posted, src, sid: x.source === 'Simplify' ? 's:' + x.id : src[0] === 'v' ? 'v:' + ((x.url.match(/go\.vansh\.nyc\/(\w+)$/) || [])[1] || '') : '' });
    }
    return { out, off };
  };
  const rows = (t) => t.split('\n').filter((l) => /^\|.*(href=|\]\(http)/.test(l)).map((l) => [l, l.split('|').map((c) => c.trim())]);
  const speedy = (repo, f, full) => async () => ({ out: rows(await text(`${GH}speedyapply/${Y}-${repo}-College-Jobs/HEAD/${f}`)).map(([l, c]) => ({ co: strip(c[1]), role: strip(c[2]), loc: strip(c[3]), url: decode([...l.matchAll(/href="([^"]+)"/g)].pop()?.[1] || ''), pay: (l.match(/\$[\d.,]+k?\/(hr|yr)/i) || [])[0] || '', kind: full ? 'Full-time' : 'Internship', src: 'sa', sid: 'a', abroad: /INTL/.test(f) })) });
  const zapply = (repo, intern) => async () => ({ out: rows(await text(`${GH}zapplyjobs/${repo}/HEAD/README.md`)).map(([l, c]) => ({ co: c[1].replace(/\*/g, ''), role: strip(c[2]), loc: strip(c[3]) + (/Canada/.test(repo) ? ', Canada' : ''), url: (l.match(/\]\((https?:[^)]+)\)[^()]*\|?\s*$/) || [])[1], sp: /Sponsor/.test(c[5] || '') ? 'Offers Sponsorship' : '', kind: intern ? 'Internship' : kindOf(c[2]), src: 'zap', sid: 'z' })).filter((x) => x.url && !/github|zapply\.jobs/.test(x.url)) });
  const S = {
    'Simplify internships': listings('s27', `SimplifyJobs/Summer${Y}-Internships`, true),
    'Simplify new grad': listings('sng', 'SimplifyJobs/New-Grad-Positions'),
    'Vansh internships': listings('v27', `vanshb03/Summer${Y}-Internships`, true),
    'Vansh new grad': listings('vng', `vanshb03/New-Grad-${Y}`),
    'SpeedyApply software': speedy('SWE', 'README.md'), 'SpeedyApply AI': speedy('AI', 'README.md'),
    'SpeedyApply software, international': speedy('SWE', 'INTERN_INTL.md'), 'SpeedyApply AI, international': speedy('AI', 'INTERN_INTL.md'),
    'SpeedyApply software new grad': speedy('SWE', 'NEW_GRAD_USA.md', 1), 'SpeedyApply AI new grad': speedy('AI', 'NEW_GRAD_USA.md', 1),
    'Zapply internships': zapply(`Internships-${Y}`, true), 'Zapply Canada': zapply(`Canada-Internships-${Y}`, true),
    'Zapply new grad': zapply(`New-Grad-Jobs-${Y}`), 'Zapply new grad software': zapply(`New-Grad-Software-Engineering-Jobs-${Y}`),
    'Canadian tech internships': async () => {
      let prev = ''; return { out: rows(await text(`${GH}negarprh/Canadian-Tech-Internships-${Y}/HEAD/README.md`)).map(([l, c]) => {
        const url = [...l.matchAll(/\]\((https?:[^)]+)\)/g)].map((m) => m[1]).filter((u) => !/shields/.test(u)).pop(), nm = strip(c[1]).replace(/[[\]*]|\(http[^)]*\)/g, '').trim(); if (!/^↳/.test(nm)) prev = nm;
        return { co: prev, role: strip(c[2]), loc: strip(c[3]) + ', Canada', url, kind: 'Internship', src: 'ca', sid: 'c' }; }) };
    },
    'SWE Job Lists new grad': async () => {
      const files = await json(`https://api.github.com/repos/TheoXiong7/${Y}-New-Grad-SWE-Jobs/contents`).catch(() => ({})), f = (files.data || []).find((x) => /all.*\.md$/i.test(x.name))?.name || 'README.md';
      return { out: [...(await text(`${GH}TheoXiong7/${Y}-New-Grad-SWE-Jobs/HEAD/${f}`)).matchAll(/^\| \[([^\]]+)\]\([^)]*\) \| \[(.+?)\]\((https[^)]+)\) \| ([^|]*) \| ([^|]*)/gm)].map((m) => ({ co: m[1], role: strip(m[2]), url: m[3], loc: m[4].trim() || 'United States', kind: 'Full-time', sp: /No\b/.test(m[5]) ? 'Does Not Offer Sponsorship' : /Yes/.test(m[5]) ? 'Offers Sponsorship' : '', src: 'theo', sid: 't' })) };
    },
    'Y Combinator': async () => {
      const seen = new Map(), paths = ['/internships', '/jobs', '/jobs/role/science', '/jobs/location/canada', ...['', '/san-francisco', '/new-york', '/remote', '/seattle', '/toronto', '/boston'].map((l) => '/jobs/role/software-engineer' + l)];
      for (const p of paths) { try { const r = await get('https://www.ycombinator.com' + p); const m = r.text.match(/data-page="([^"]+)"/); for (const j of (m && JSON.parse(decode(m[1])).props.jobPostings) || []) seen.set(j.id, j); } catch (e) { if (p === '/internships') throw e; } await sleep(500); }
      return { out: [...seen.values()].filter((j) => j.type !== 'Contract' && (j.type === 'Internship' || /new grads ok|1\+/.test(j.minExperience || ''))).map((j) => ({ co: j.companyName, role: j.title, loc: j.location, url: 'https://www.ycombinator.com' + j.url, pay: j.salaryRange || '', kind: j.type === 'Internship' ? 'Internship' : 'Full-time', sp: j.visa === 'Will sponsor' ? 'Offers Sponsorship' : j.visa === 'US citizen/visa only' ? 'Does Not Offer Sponsorship' : '', src: 'yc' })) };
    },
    'Job Bank Canada': async () => {
      const out = []; for (const k of ['software developer intern', 'junior software developer', 'machine learning', 'junior programmer', 'artificial intelligence', 'data analyst student', 'software engineer', 'web developer']) {
        const t = await text('https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed?searchstring=' + encodeURIComponent(k)).catch(() => '');
        for (const e of t.split('<entry>').slice(1)) { const c = (r) => strip((e.match(r)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '')); const role = c(/<title[^>]*>([\s\S]*?)<\/title>/), sum = c(/<summary[^>]*>([\s\S]*?)<\/summary>/).replace(/\s+/g, ' ');
          if (!/software developer|web developer|computing solutions developer|applications developer|programmer|software engineer|data|machine learning/i.test(role)) continue;
          out.push({ co: sum.match(/Employer:\s*(.*?)\s*(Salary|Location|$)/)?.[1] || '', role, loc: (sum.match(/Location:\s*(.*?)\s*Employer/)?.[1] || '') + ', Canada', url: decode(e.match(/<link[^>]*href="([^"]+)"/)?.[1] || '').replace(/;jsessionid=[^?]+/, ''), kind: kindOf(role), src: 'jobbank' }); } await sleep(5200); }
      return { out };
    },
    'University of Toronto jobs': async () => {
      const out = []; for (const k of ['developer', 'software', 'machine learning', 'programmer', 'data analyst']) { const r = await get('https://jobs.utoronto.ca/search/?q=' + encodeURIComponent(k)); for (const m of r.text.matchAll(/class="jobTitle-link"[^>]*href="([^"]+)"[^>]*>([^<]+)/g)) out.push({ co: 'University of Toronto', role: strip(m[2]), loc: 'Toronto, Canada', url: 'https://jobs.utoronto.ca' + decode(m[1]), kind: kindOf(m[2]), src: 'uoft' }); await sleep(1500); }
      return { out: out.filter((x) => /develop|softw|programm|\bdata\b|machine|\bai\b/i.test(x.role)) };
    },
  };
  // Optional extra boards through a local career-ops checkout (MIT), when settings name one.
  if (s.careerOpsPath && fs.existsSync(path.join(s.careerOpsPath, 'providers', '_http.mjs'))) {
    const E = { builtin: [{ builtin: { queries: ['software engineer intern', 'new grad software engineer', 'machine learning intern', 'junior ai engineer', 'data intern'], max_pages: 3 } }], 'startup-jobs': ['software-engineer', 'machine-learning-engineer', 'junior-software-engineer', 'software-engineer-intern'].map((role) => ({ startup_jobs: { role } })), 'a16z-speedrun-talent': ['intern', 'new grad', 'junior engineer'].map((q) => ({ q, max_pages: 6 })), himalayas: [{ q: 'software engineer', seniority: ['Entry-level'], max_pages: 6 }, { q: 'machine learning', seniority: ['Entry-level'], max_pages: 6 }, { q: 'intern', max_pages: 6 }], hackernews: [{}], jobicy: [{ geo: 'usa', industry: 'engineering', max_pages: 4 }, { geo: 'canada', max_pages: 4 }], getro: ['techjobfinder.investottawa.ca', 'jobs.insightpartners.com', 'careers.marsdd.com', 'jobs.communitech.ca'].map((h) => ({ careers_url: `https://${h}/jobs`, getro_max_pages: 10 })) };
    const imp = (f) => import(pathToFileURL(path.join(s.careerOpsPath, 'providers', f)).href);
    for (const [k, es] of Object.entries(E)) S['Board: ' + k] = async () => {
      const { makeHttpCtx } = await imp('_http.mjs'), P = (await imp(k + '.mjs')).default, out = []; let err;
      for (const e of es) try { out.push(...(await Promise.race([P.fetch({ name: k, provider: k, enabled: true, ...e }, { ...makeHttpCtx({}) }), sleep(75000).then(() => { throw new Error('time limit'); })]))); } catch (x) { err = x; }
      if (!out.length && err) throw err;
      return { out: out.filter((j) => j.url && EARLY.test(j.title || '')).map((j) => ({ co: j.company || '', role: j.title.slice(0, 140), loc: j.location || '', url: j.url, kind: kindOf(j.title), src: k })) };
    };
  }
  return S;
}

// Company boards already met in earlier searches, read directly for roles the lists have not picked up.
export function boardTokens(urls) {
  const T = new Map();
  for (const raw of urls) { try { const u = new URL(raw), p = u.pathname.split('/')[1]; const k = u.host === 'jobs.ashbyhq.com' ? 'ashby' : u.host === 'jobs.lever.co' ? 'lever' : /(^|\.)greenhouse\.io$/.test(u.host) ? 'greenhouse' : ''; const t = u.searchParams.get('for') || p; if (k && t && /^[\w%.-]+$/.test(t) && t !== 'embed') T.set(k + ':' + t.toLowerCase(), [k, t]); } catch {} }
  return [...T.values()];
}
const TECH = /software|\bswe\b|\bsde\b|developer|programm|machine learning|artificial intell|\bai\b|\bml\b|\bllm|\bdata (scien|eng|anal)|back.?end|front.?end|full.?stack|devops|\bsre\b|site reliab|computer|forward deployed|infrastructure|platform|cloud|quant|research (engineer|scientist|intern)|security eng|firmware|embedded|technology (analyst|associate|intern)/i;
export async function readBoard([k, t], company) {
  const j = await board(k, t); if (!j) return null;
  const L = k === 'lever' ? j.map((x) => ({ role: x.text, url: x.hostedUrl, loc: (x.categories?.allLocations || [x.categories?.location]).join('; '), d: x.createdAt / 1000 }))
    : k === 'ashby' ? j.jobs.filter((x) => x.isListed !== false).map((x) => ({ role: x.title, url: x.jobUrl, loc: [x.location, x.address?.postalAddress?.addressCountry, ...(x.secondaryLocations || []).map((z) => z.location)].filter(Boolean).join('; '), d: Date.parse(x.publishedAt) / 1000 }))
      : j.jobs.map((x) => ({ role: x.title, url: x.absolute_url, loc: x.location?.name || '', d: Date.parse(x.first_published || x.updated_at) / 1000 }));
  return { live: L.map((x) => x.url), out: L.filter((x) => EARLY.test(x.role) && TECH.test(x.role) && !(x.d < Date.now() / 1000 - 120 * 86400)).map((x) => ({ ...x, co: company, kind: kindOf(x.role), src: 'board' })) };
}
