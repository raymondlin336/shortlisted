// Reads one posting. Prefers the public feed behind each hiring site; falls back to the page itself.
import { get, json, strip, decode, Refused, Disallowed } from './net.mjs';

const day = (v) => (typeof v === 'number' ? new Date(v).toISOString() : String(v || '')).match(/^\d{4}-\d\d-\d\d/)?.[0] || '';
const open = (title, txt, x = {}) => ({ st: 'open', title: title || '', txt: (txt || '').slice(0, 16000), pay: x.pay || '', end: day(x.end), posted: day(x.posted), loc: x.loc || '' });
const gone = (why) => ({ st: 'gone ' + why });
const GH = { lyft: 'lyft', stripe: 'stripe', instacart: 'instacart', coinbase: 'coinbase', mongodb: 'mongodb', pinterest: 'pinterest' };
const HOSTS = {
  async workday(u) {
    const m = u.pathname.match(/^\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)\/(job\/.+?)(\/apply.*)?$/); if (!m) return page(u.href);
    const tenant = /myworkdaysite/.test(u.host) ? null : u.host.split('.')[0]; if (!tenant) return page(u.href);
    const r = await json(`https://${u.host}/wday/cxs/${tenant}/${m[1]}/${m[2]}`); if (r.status === 404 || r.status === 410) return gone(r.status); if (!r.data) return null;
    const j = r.data.jobPostingInfo; return j.canApply === false ? { st: 'closed' } : open(j.title, strip(j.jobDescription), { end: j.endDate, posted: j.startDate, loc: [j.location, ...(j.additionalLocations || [])].join('; ') });
  },
  async ashby(u) {
    const [, o, id] = u.pathname.split('/'); const j = await board('ashby', o); if (!j) return null;
    const x = j.jobs.find((z) => z.id === id); return x ? open(x.title, x.descriptionPlain, { posted: x.publishedAt, pay: x.compensation?.compensationTierSummary, loc: [x.location, ...(x.secondaryLocations || []).map((s) => s.location)].join('; ') }) : gone('not on board');
  },
  async lever(u) {
    const [, o, id] = u.pathname.split('/'); const r = await json(`https://api.lever.co/v0/postings/${o}/${id}`); if (r.status === 404) return gone(404); if (!r.data) return null;
    const j = r.data; return open(j.text, strip([j.description, ...(j.lists || []).map((l) => l.text + '\n' + l.content), j.additional, j.salaryDescription].filter(Boolean).join('\n')), { posted: j.createdAt, loc: (j.categories?.allLocations || []).join('; ') });
  },
  async smartrecruiters(u) {
    const m = u.pathname.match(/\/([^/]+)\/(\d+)/); if (!m) return page(u.href); const r = await json(`https://api.smartrecruiters.com/v1/companies/${m[1]}/postings/${m[2]}`); if (r.status === 404) return gone(404); if (!r.data) return null;
    const j = r.data; return j.active === false ? { st: 'closed' } : open(j.name, strip(Object.values(j.jobAd.sections).map((s) => (s.title || '') + '\n' + (s.text || '')).join('\n')), { posted: j.releasedDate, loc: j.location?.fullLocation || j.location?.city });
  },
  async oracle(u) {
    const id = u.pathname.match(/job\/([^/]+)/)?.[1], site = u.pathname.match(/sites\/([^/]+)/)?.[1]; if (!id || !site) return page(u.href);
    const r = await json(`https://${u.host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${id}%22,siteNumber=${site}`); if (!r.data) return null;
    const j = r.data.items?.[0]; return j ? open(j.Title, strip([j.ExternalDescriptionStr, j.ExternalResponsibilitiesStr, j.ExternalQualificationsStr, j.CorporateDescriptionStr].filter(Boolean).join('\n')), { end: j.ExternalPostedEndDate, posted: j.ExternalPostedStartDate, loc: j.PrimaryLocation }) : gone('not listed');
  },
  async workable(u) {
    const m = u.pathname.match(/^\/([^/]+)\/j\/([A-Z0-9]+)/i); if (!m) return page(u.href); const r = await json(`https://apply.workable.com/api/v2/accounts/${m[1]}/jobs/${m[2]}`);
    if (r.status === 404 || r.status === 410) return gone(r.status); if (!r.data) return null; const j = r.data; return j.state && j.state !== 'published' ? { st: 'closed' } : open(j.title, strip([j.description, j.requirements, j.benefits].filter(Boolean).join('\n')), { posted: j.published });
  },
  async bamboo(u) {
    const id = u.pathname.match(/\d+/)?.[0] || u.searchParams.get('id'); const r = await json(`https://${u.host}/careers/${id}/detail`); if (r.status === 404) return gone(404); const j = r.data?.result?.jobOpening;
    return j ? (/open/i.test(j.jobOpeningStatus) ? open(j.jobOpeningName, strip(j.description)) : { st: 'closed' }) : null;
  },
  async recruitee(u) {
    const s = u.pathname.match(/\/o\/([^/?]+)/)?.[1]; const j = await board('recruitee', u.host); if (!j || !s) return null; const o = j.offers.find((x) => x.slug === s); return o ? open(o.title, strip(o.description + '\n' + (o.requirements || '')), { posted: o.published_at }) : gone('not on board');
  },
  async eightfold(u) {
    const p = await page(u.href).catch((e) => { if (e instanceof Refused) throw e; return null; }); if (p) return p;
    const id = u.pathname.match(/job\/(\d+)/)?.[1]; if (!id) return null; const d = u.host.endsWith('eightfold.ai') ? u.host.split('.')[0] + '.com' : u.host.split('.').slice(-2).join('.');
    const r = await json(`https://${u.host}/api/apply/v2/jobs/${id}?domain=${d}`); const j = r.data; return j?.job_description ? open(j.name, strip(j.job_description)) : null;
  },
  async icims(u) { u.searchParams.set('in_iframe', '1'); return page(u.href); },
};
async function greenhouse(u, html = '') {
  const id = u.searchParams.get('gh_jid') || u.searchParams.get('token') || u.pathname.match(/(\d{7,})/)?.[1]; if (!id) return null;
  const base = u.host.split('.').slice(-2)[0], own = /greenhouse\.io$/.test(u.host);
  const token = html.match(/greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=|v1\/boards\/|embed\/job_app\?for=)([\w-]+)/)?.[1] || u.searchParams.get('for') || (own ? u.pathname.split('/')[1] : GH[base] || base);
  const r = await json(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs/${id}`);
  if (r.status === 404) return own ? gone(404) : null; if (!r.data) return null;
  const j = r.data; return open(j.title, strip(decode(j.content)), { posted: j.first_published, end: j.application_deadline, loc: j.location?.name });
}
// Whole-board feeds, fetched once per run.
const boards = new Map();
export function board(kind, token) {
  const k = kind + ':' + token, U = { ashby: `https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=true`, greenhouse: `https://boards-api.greenhouse.io/v1/boards/${token}/jobs`, lever: `https://api.lever.co/v0/postings/${token}?mode=json`, recruitee: `https://${token}/api/offers/` };
  if (!boards.has(k)) boards.set(k, json(U[kind], { timeout: 40000 }).then((r) => r.data).catch((e) => { if (e instanceof Refused) throw e; return null; }));
  return boards.get(k);
}
export const clearBoards = () => boards.clear();

const uj = (s) => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };
async function page(url) {
  const r = await get(url); if (r.status === 404 || r.status === 410) return gone(r.status);
  if (/[?&]notFound=|\/(404|job-not-found)(\/|\?|$)/i.test(r.url)) return { st: 'closed' }; if (/\/(login|signin|sign-in|globalsso)\b|SAML/i.test(r.url) || r.status !== 200) return null;
  for (const m of r.text.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let d; try { d = JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; }
    const j = [d].flat().concat(d?.['@graph'] || []).find((x) => [x?.['@type']].flat().includes('JobPosting')); if (!j) continue;
    let t = strip(j.description); for (const k of ['responsibilities', 'qualifications', 'skills', 'experienceRequirements']) if (typeof j[k] === 'string' && !t.includes(strip(j[k]).slice(0, 60))) t += '\n\n' + strip(j[k]);
    if (t.length >= 300) { const v = j.baseSalary?.value; return open(decode(j.title), t, { posted: j.datePosted, end: j.validThrough, loc: [j.jobLocation].flat().map((l) => { const a = l?.address; return typeof a === 'string' ? a : [a?.addressLocality, a?.addressRegion, a?.addressCountry?.name || a?.addressCountry].filter((z) => typeof z === 'string').join(', '); }).filter(Boolean).slice(0, 6).join('; '), pay: v?.minValue ? `${j.baseSalary.currency || ''} $${v.minValue} - ${v.maxValue || ''} ${v.unitText || ''}` : '' }); }
  }
  const u = new URL(url); if (u.searchParams.get('gh_jid')) { const g = await greenhouse(u, r.text); if (g) return g; }
  const title = strip((r.text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || r.text.match(/<title[^>]*>([^<]*)/i) || [])[1]);
  let b = ''; for (const m of r.text.matchAll(/"(?:job_?description|description|content|qualifications|requirements|responsibilities|externalDescription|jobPostingContent|body)"\s*:\s*"((?:[^"\\]|\\.){200,})"/gi)) b += strip(uj(m[1])) + '\n';
  const main = strip(r.text.replace(/<(nav|header|footer|select|form)\b[\s\S]*?<\/\1>/gi, ' '));
  const t = main.length >= 600 ? main : b.length >= 400 ? b : main; return open(title, t);
}
const kind = (h) => (/myworkday(jobs|site)\.com$/.test(h) ? 'workday' : h === 'jobs.ashbyhq.com' ? 'ashby' : h === 'jobs.lever.co' ? 'lever' : /smartrecruiters\.com$/.test(h) ? 'smartrecruiters' : /oraclecloud\.com$/.test(h) ? 'oracle' : h === 'apply.workable.com' ? 'workable' : /bamboohr\.com$/.test(h) ? 'bamboo' : /recruitee\.com$/.test(h) ? 'recruitee' : /eightfold\.ai$/.test(h) ? 'eightfold' : /icims\.com$/.test(h) ? 'icims' : '');
export async function readPosting(url) {
  const u = new URL(url), k = kind(u.host);
  if (!k && (u.searchParams.get('gh_jid') || /greenhouse\.io$/.test(u.host))) { const g = await greenhouse(u); if (g) return g; }
  return (await (k ? HOSTS[k](u) : page(url))) || { st: 'unreadable' };
}
export { Refused, Disallowed };
