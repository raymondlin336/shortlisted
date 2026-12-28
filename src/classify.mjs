// Turns a listing plus its posting text into a reviewed role: open, dropped with a reason, or closed.
import { createHash } from 'node:crypto';
import { visa, flags, tier, cuts, skill, me as person } from './rules.mjs';

const CLOSED = /no longer (accepting|available|open|active|posted)|position (has been|is) (filled|closed)|job (is|has been) (closed|filled|expired|removed)|posting (has )?(expired|closed)|this (job|position|requisition) (is|has) (no longer|been (filled|closed))|applications? (are|is) (now )?closed|page (you.{0,30}|was )?not found|job not found/i;
const STRONG = /release eng|applications? eng|performance eng|information system|business (systems )?analyst|software|\bswe\b|\bsde\b|developer|programm|\bai\b|artificial|machine learning|\bml\b|\bllm|\bdata\b|analytics|back.?end|front.?end|full.?stack|cloud|devops|\bsre\b|cyber|security|quant|algorithm|robotic|autonom|perception|embedded|firmware|compiler|computer|automation|technology|technical|\bit\b|information (tech|sys)|product manag|web\b|mobile|\bios\b|android|agent|forward deployed|solutions engineer|systems engineer|\bqa\b|test engineer|gpu|simulation|blockchain|bioinformatic|informatic/i;
const JUNK = /therapist|physician|business development|development officer|fundrais|newsletter|plasma|dental|nurse|attorney|loan|insurance agent|bartend|security (guard|officer)|loss prevention|physical security|medical (assistant|tech)|radiolog|surgical|veterinar/i;
const PAY = /(US|CA|C|USD|CAD)?\s?\$\s?\d[\d,.]*\s?k?\s*(\/\s?(hr|hour|year|yr))?\s*(-|–|—|to|and)\s*(US|CA|C|USD|CAD)?\s?\$?\s?\d[\d,.]*\s?k?\s*(per hour|per year|\/\s?(hr|hour|year|yr)|an hour|hourly|annually|USD|CAD)?/i;

export const roleId = (x) => 'l' + createHash('sha1').update(x.co.toLowerCase() + '|' + x.role.toLowerCase() + '|' + x.url).digest('hex').slice(0, 10);
export const roleKey = (co, t) => (co + '|' + t).toLowerCase().replace(/\b(summer|fall|spring|winter|20\d\d)\b/g, '').replace(/[^a-z0-9|]/g, '');

export function classify(x, d = {}, me = person()) {
  const { s } = me, needUS = s.needsUsSponsorship;
  let t = (d.txt || '').replace(/<[^>]+>/g, ' ');
  const j = t.search(/(&quot;|&#34;)[^&]{1,60}(&quot;|&#34;):/); if (j > 0) t = t.slice(0, j);
  const st = d.st || '', out = (state, reason) => ({ state, reason: String(reason).slice(0, 260) });
  if (/^gone(?!\?)|closed|html (404|410)/.test(st)) return out('closed', st);
  if ((t.length < 3500 && CLOSED.test(t)) || CLOSED.test(t.slice(0, 250))) return out('closed', t.match(CLOSED)[0]);
  const read = t.length >= 600 && /responsib|qualif|require|experience|you will|you'll|degree|intern|role|team/i.test(t) && !/enable javascript|captcha|verify you are/i.test(t.slice(0, 600));
  if (!read) t = '';
  const v = visa(t, x.reg);
  if (needUS && x.src !== 'yc' && /ycombinator|workatastartup/.test(x.url) && /US citizen\/visa only/i.test(t) && !/Will sponsor/i.test(t)) return out('dropped', 'no sponsorship: YC lists it as US citizen/visa only');
  if (needUS && v.no) return out('dropped', 'no sponsorship: ' + v.no);
  if (needUS && v.cit) return out('dropped', 'citizens or residents only: ' + v.cit);
  if (!s.inCoop && v.coop) return out('dropped', 'co-op required: ' + v.coop);
  const tag = !needUS || x.reg === 'Canada' ? '' : /Not Offer/.test(x.sp) ? 'ns' : /Citizenship/.test(x.sp) ? 'cit' : '';
  if (!read && tag) return out('dropped', (tag === 'ns' ? 'no sponsorship' : 'citizens or residents only') + ': label on a job list');
  const F = flags(x, t, me).filter((f) => !/Incomplete/.test(f));
  const yrs = +(F.map((f) => f.match(/^Asks for (\d+)\+ years/)).filter(Boolean)[0] || [])[1] || 0;
  if (x.kind === 'Full-time' && yrs > s.maxYearsExperience) return out('dropped', `not entry level: ${yrs} years`);
  if (!s.inCoop && /co-?op\b/i.test(x.role)) F.push('Called a co-op; confirm your school does not need to be enrolled in one');
  if (early(x.role, s)) F.push('May start before ' + s.earliestStart);
  if (tag) F.push(tag === 'ns' ? 'A job list says it does not sponsor; the posting does not say so' : 'A job list says citizenship is needed; the posting does not say so');
  if (needUS && v.maybe) F.push('Says it may not support some US visas or a future H-1B');
  if (needUS && v.auth) F.push('Says you must be authorized to work in the US');
  if (v.clear) F.push('Mentions a security clearance');
  if (v.exp) F.push('Mentions export control rules');
  const r = tier(x, t, me);
  const gradOnly = F.some((f) => /PhD|MBA|JD|MD\b/.test(f) && !/^Asks for a Master's or PhD|^Listed for Master's or PhD/.test(f));
  if (gradOnly) r.tier = 3; else if (F.some((f) => /Master/.test(f)) || yrs >= 3) r.tier = Math.max(2, r.tier);
  if (F.some((f) => /^Graduation date/.test(f))) r.score -= 12;
  if (F.length > 1) r.score -= 3 * (F.length - 1);
  if (/high.?school/i.test(x.role)) { F.push('Must be a high school student'); r.tier = 3; }
  if (/TS\/SCI|\bcleared\b|clearance|polygraph|top secret/i.test(x.role)) { F.push('Title mentions a security clearance, which usually needs US citizenship'); r.tier = 3; }
  const tech = /python|\bjava\b|\bsql\b|programming|software|coding|computer science/i.test(t) || (!read && /^(Software|AI|Quant)/.test(x.cat || ''));
  if (JUNK.test(x.role) || (r.tier === 3 && !STRONG.test(x.role) && !tech)) return out('dropped', 'unrelated work');
  if (x.kind === 'Full-time' && /\b(III|IV|V)\b|engineer [345]\b|\bmid[- ]?(level|senior)|intermediate (?!or)|\bmanager\b(?!.*(new grad|associate|graduate|rotation|early))/i.test(x.role) && !/junior|new grad|entry|associate|early/i.test(x.role)) return out('dropped', 'not entry level: title');
  const pay = String(x.pay || (d.pay && String(d.pay).slice(0, 60)) || (t.match(PAY) || [])[0] || '').replace(/\s+/g, ' ').trim();
  const end = (x.end || d.end || '').slice(0, 10), hard = /^(Asks for|Listed for|Graduation|Must be|For students)/;
  const c = cuts(x, t, F, me), sk = skill(x, t, c, read, me), U = [...new Set(F)], us = x.reg !== 'Canada' && x.reg !== 'Mexico';
  const sp = us ? (v.yes || (/^Offers/.test(x.sp || '') && !read) ? 1 : read ? 2 : 3) : v.yes ? 1 : 0;
  return { state: 'open', reason: '', role: {
    id: x.id || roleId(x), key: roleKey(x.co, x.role), co: x.co || 'Company not stated', role: x.role, url: x.url, loc: x.loc || 'Location not stated', reg: x.reg, full: x.kind === 'Full-time' ? 1 : 0,
    tier: r.tier, score: Math.round(r.score), sp, hard: U.filter((f) => hard.test(f)),
    soft: [...U.filter((f) => !hard.test(f)), ...(!read ? ['Posting not read yet; check its rules'] : []), ...(x.term || x.kind === 'Full-time' || new RegExp(`${s.searchYear}|${s.searchYear + 1}`).test(x.role) ? [] : ['Start date not stated'])],
    pay: /\d/.test(pay) && pay.length < 70 ? pay : '', end: /^20\d\d-\d\d-\d\d$/.test(end) && end >= new Date().toISOString().slice(0, 10) ? end : '',
    have: sk.have.slice(0, 6), lvl: sk.lvl, miss: sk.miss.slice(0, 5), cuts: c, posted: x.d > 1e9 ? Math.floor(x.d / 86400) : 0, places: x.places || [], read: read ? 1 : 0,
    src: { term: x.term || '', cat: x.cat || '', deg: x.deg || [], sp: x.sp || '', src: x.src || '' } } };
}

const SEASON = { winter: 1, spring: 1, summer: 5, fall: 9, autumn: 9, january: 1, february: 2, march: 3, april: 4 };
// True when every season-and-year named in the text begins before the earliest start.
export function early(text, s = person().s) {
  const [y, m] = s.earliestStart.split('-').map(Number);
  const T = [...String(text).matchAll(/\b(winter|spring|summer|fall|autumn|january|february|march|april)(?: \d{1,2},)? ?,?(20\d\d)/gi)].map((a) => +a[2] * 12 + SEASON[a[1].toLowerCase()]);
  return T.length > 0 && Math.max(...T) < y * 12 + m;
}
// Runs the rules again on a stored role, after settings or its text change.
export function reclassify(r, posting, me) {
  const x = { ...r.src, id: r.id, co: r.co, role: r.role, url: r.url, loc: r.loc, reg: r.reg, kind: r.full ? 'Full-time' : 'Internship', d: (r.posted || 0) * 86400, places: r.places, pay: r.pay, end: r.end, deg: r.src?.deg || [], sp: r.src?.sp || '' };
  return classify(x, posting || {}, me);
}
