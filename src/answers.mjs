// The answers for each application form are kept with the application, so the user can read and edit them on the page,
// and a form whose window has closed can be opened and filled in again. Nothing here submits.
// One answer: { k: field, w: kind, q: question, a: answer, o: choices, m: many, r: required, s: short label for the user,
//               d: draft to check, e: edited by the user, u: was edited by the user before }. w "self" is only ever done by the user.
import path from 'node:path';
import * as D from './db.mjs';
import * as F from './form.mjs';
import { at, settings } from './home.mjs';
import { attachment, attachName } from './files.mjs';

const SELF = /\b(i (agree|accept|consent|certify|acknowledge|have read|understand)|terms (of|and)|privacy (policy|notice|agreement)|consent|certify|signature|e-?sign|social security|passport number|bank account|card number)\b|\bS[SI]N\b/i;
const SHAKY = /^:|«|radix|headlessui|react-aria|downshift|^mui-|^\d+$/i, FIX = 'Enter this on the form yourself: ', ALSO = ['Skipped', 'Applied', 'Responded', 'Assessment', 'Interview', 'Offer', 'Rejected', 'Closed'];
const tidy = (t) => String(t ?? '').replace(/\s+/g, ' ').trim(), low = (t) => tidy(t).toLowerCase(), list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const keys = (f) => [f.id && !SHAKY.test(f.id) && '#' + f.id, f.name && '@' + f.name, '?' + low(f.question || f.label)].filter(Boolean);

// Turns the fields on screen into questions, with one entry for each group of options.
export function questions({ fields, buttons = [] }) {
  const Q = [], G = new Map(), put = (g, make, opt, on, ref) => { let x = G.get(g); if (!x) { x = { ...make(), o: [], refs: [], a: [] }; G.set(g, x); Q.push(x); } x.o.push(opt); x.refs.push(ref); if (on) x.a.push(opt); return x; };
  for (const f of fields) {
    const text = tidy(f.question || f.label), box = /^(attach|upload|choose|browse|drag|drop|select)\b/i.test(tidy(f.label)); if (f.kind === 'file' && box) f.label = f.question && !/^(attach|upload)/i.test(f.question) ? f.question : /resume|cv/i.test(f.id || f.name) ? 'Resume' : /cover/i.test(f.id || f.name) ? 'Cover letter' : f.label;
    if (['checkbox', 'radio'].includes(f.kind)) { const x = put(f.kind + (f.name || f.question || f.label), () => ({ keys: [f.name && '@' + f.name, ...keys(f)].filter(Boolean), w: f.kind, q: text }), tidy(f.label), f.checked, f.ref); if (f.required) x.r = 1; continue; }
    const place = f.name === 'location' || /location-input/.test(f.id || ''), w = f.kind === 'file' ? 'file' : f.kind === 'password' ? 'self' : f.kind === 'select' ? 'select' : place && f.kind !== 'choose' ? 'place' : f.kind === 'choose' ? 'pick' : f.kind === 'long text' ? 'area' : f.kind === 'tel' ? 'phone' : 'text';
    Q.push({ keys: keys(f), w, q: tidy(f.label || f.question), refs: [f.ref], a: f.many ? f.values : f.value || '', ...(f.options ? { o: f.options.filter((o) => !/^(select|please select|choose|--)/i.test(o)) } : {}), ...(f.many ? { m: 1 } : {}), ...(f.required ? { r: 1 } : {}) });
  }
  for (const b of buttons) if (b.question) put('b' + b.question, () => ({ keys: ['?' + low(b.question)], w: 'button', q: tidy(b.question), ...(/\*\s*$/.test(b.question) ? { r: 1 } : {}) }), b.text, b.chosen, b.ref);
  // The same wording twice (two jobs, two schools) needs a number to tell them apart.
  const n = {}; for (const x of Q) { x.keys = x.keys.map((k) => { n[k] = (n[k] || 0) + 1; return n[k] > 1 ? `${k}~${n[k]}` : k; }); if (x.w === 'checkbox') x.m = 1; else if (['radio', 'button'].includes(x.w)) x.a = x.a[0] || ''; if (x.w === 'select' && /^(select|please select|choose|--)/i.test(x.a)) x.a = ''; if (SELF.test(x.q) || (x.o?.length === 1 && SELF.test(x.o[0]))) x.w = 'self'; }
  return Q;
}
const find = (Q, x) => Q.find((q) => q.keys.includes(x.k)) || Q.find((q) => low(q.q) === low(x.q) && Q.filter((y) => low(y.q) === low(x.q)).length === 1);
const digits = (v) => String(v).replace(/\D/g, '').slice(-10), flat = (v) => list(v).map(low).sort().join('|');
async function same(x, now) {
  if (x.w === 'cv' || x.w === 'file') { if (!x.a) return true; return low(now).includes(low(attachName(await attachment(x.a)))); }
  if (x.w === 'phone') return digits(now) === digits(x.a); if (x.w === 'place') return low(now).startsWith(low(String(x.a).split(',')[0]));
  return flat(now) === flat(x.a);
}

async function put(form, x, q, place) {
  const say = (r) => { if (r.failed.length) throw new Error(r.failed[0].why); };
  if (['checkbox', 'radio'].includes(q.w)) { const want = list(x.a).map(low), lost = list(x.a).filter((v) => !q.o.some((o) => low(o) === low(v))); if (lost.length) throw new Error(`"${lost[0]}" is not one of the choices: ${q.o.join(' | ')}`); const L = q.o.map((o, i) => ({ ref: q.refs[i], value: want.includes(low(o)) })).filter((y) => q.w === 'checkbox' || y.value); return L.length ? say(await F.fillForm(form, L)) : null; }
  if (q.w === 'button') { const i = q.o.findIndex((o) => low(o) === low(x.a)); if (i < 0) throw new Error(`"${x.a}" is not one of the choices: ${q.o.join(' | ')}`); return F.pressChoice(form, q.refs[i]); }
  if (q.w === 'pick' && q.m) { const extra = q.a.filter((v) => !list(x.a).some((y) => low(y) === low(v))); if (extra.length) await F.unpick(form, q.refs[0], extra); const add = list(x.a).filter((v) => !q.a.some((y) => low(y) === low(v))); return add.length ? say(await F.fillForm(form, [{ ref: q.refs[0], value: add }])) : null; }
  if (['pick', 'select'].includes(q.w) && !list(x.a).length) return null;
  say(await F.fillForm(form, [{ ref: q.refs[0], value: q.w === 'pick' ? list(x.a)[0] : String(x.a ?? ''), ...(['phone', 'place'].includes(q.w) ? { w: q.w, place } : {}) }]));
}

const LOST = 'The form reloaded or disappeared while it was being filled in. Call open_and_fill again.';
// Pages sometimes reload while loading, which leaves nothing to read for a moment.
async function onScreen(form, all) { for (let i = 0; i < 8; i++) { const Q = questions(await F.readAll(form)); if (all.some((x) => find(Q, x))) return Q; await F.rest(form, 750); } return null; }
// Types the given answers in, reads every one back, and tries twice more where a form cleared or changed something.
async function fill(form, todo, all) {
  const why = new Map(), place = all.find((x) => x.w === 'place' || (/location|city/i.test(x.q) && /,/.test(x.a || '')))?.a; let bad = [], gone = [];
  for (let round = 0; round < 3; round++) {
    bad = []; gone = []; let Q = await onScreen(form, all); if (!Q) throw new Error(LOST);
    let lost = 0; for (const x of todo) {
      if (x.w === 'self') continue; if (['cv', 'file'].includes(x.w) && round && (await attachment(x.a).then((f) => F.shows(form, attachName(f)), () => false))) continue; let q = find(Q, x); if (!q) { gone.push(x); if (++lost === 4) { const again = await onScreen(form, all); if (!again) throw new Error(LOST); Q = again; } continue; } lost = 0; if (q.w === 'self') { bad.push(x); why.set(x, 'Left for the user: this is theirs to tick or sign.'); continue; }
      try { if (await same(x, q.a)) continue; bad.push(x); if (round === 2) { if (!why.has(x)) why.set(x, 'the form shows: ' + (list(q.a).join(', ') || 'nothing')); continue; } why.delete(x); await put(form, x, q, place); if (['radio', 'button', 'select', 'pick', 'checkbox'].includes(q.w)) Q = questions(await F.readAll(form)); } catch (e) { bad.includes(x) || bad.push(x); why.set(x, e.message.slice(0, 400)); }
    }
    if (!bad.length && !(gone.length && round < 1)) break;
  }
  // A form can reload itself after everything was typed in, so make sure it is still there and still filled in.
  if (!(await onScreen(form, all))) throw new Error(LOST); return { bad, gone, why };
}
const rel = (v) => { const r = path.relative(at('resumes'), path.resolve(String(v))); return path.isAbsolute(String(v)) && !r.startsWith('..') && !path.isAbsolute(r) ? r : v; };
const need = (id) => { const a = D.getDoc('applications', id); if (!a) throw new Error('No application with id ' + id); if (ALSO.includes(a.status)) throw new Error(`${a.company} is already ${a.status}, so its form was left alone.`); return a; };

function finish(id, { bad }, opened, extra = {}) {
  const a = D.getDoc('applications', id), B = new Set(bad.map((x) => x.k));
  const answers = a.answers.map((x) => { const y = { ...x }; if (B.has(x.k)) return { ...y, d: 1, s: FIX + x.q }; if (y.s?.startsWith(FIX)) { delete y.s; delete y.d; } if (y.e) { delete y.e; y.u = 1; } return y; });
  const left = answers.filter((x) => (x.w === 'self' && x.s) || x.d || (x.r && x.w !== 'self' && !list(x.a).length)).length;
  D.patchDoc('applications', id, { ...extra, answers, sent: '', before: '', prepared: new Date().toISOString(), nextStep: 'Form filled in, not submitted. ' + (left ? 'Check the answers, then submit it.' : 'Nothing else needed. Check it over and submit.'), events: [...(a.events || []), D.event(opened ? 'Opened the form and filled in the saved answers. Not submitted.' : 'Updated the open form. Not submitted.')] });
  return left;
}

// Saves answers for the form on screen and types them in. Every question is kept, so the user sees blanks as well.
export async function saveAnswers({ id, form, answers, for_user = [], replace_user_edits, cv }) {
  const a = need(id), seen = await F.readAll(form), Q = questions(seen), old = a.answers || [], used = new Set(), kept = [], unknown = [], names = Object.keys(settings().resumes || {}), used2 = new Set();
  const given = new Map(), at1 = (ref) => Q.find((q) => q.refs.includes(ref));
  for (const x of answers) { const q = at1(x.ref); if (!q) { unknown.push(x.ref); continue; } const opt = q.o?.[q.refs.indexOf(x.ref)], g = given.get(q) || { ...x, value: undefined }; if (typeof x.value === 'boolean') { if (x.value) g.value = q.m ? [...list(g.value), opt] : opt; else g.value ??= q.m ? [] : ''; } else g.value = q.m ? [...new Set([...list(g.value), ...list(x.value)])] : x.value; if (x.draft) g.draft = true; given.set(q, g); }
  if (unknown.length) throw new Error('Nothing was saved. Unknown fields: ' + unknown.join(', ') + '. Read the form again.');
  const short = new Map(for_user.map((x) => [at1(x.ref), x.short])), out = [];
  for (const q of Q) {
    const was = old.find((x) => q.keys.includes(x.k)) || old.find((x) => !used.has(x) && low(x.q) === low(q.q)); if (was) used.add(was); const g = given.get(q), mine = was && (was.e || was.u) && !replace_user_edits; let v = g?.value;
    if (v !== undefined && mine && flat(v) !== flat(was.a)) { kept.push(q.q); v = undefined; } if (q.w === 'file' && v) v = rel(v);
    const w = q.w === 'file' && (names.includes(v ?? was?.a) || /resume|\bcv\b/i.test(q.q)) ? 'cv' : q.w; let o = q.o; if (w === 'pick' && !o) o = was?.o || (await F.choices(form, q.refs[0]));
    let k = q.keys[0]; if (used2.has(k)) k = q.keys.find((y) => !used2.has(y)) || k + '~' + used2.size; used2.add(k);
    const x = { k: was?.k || k, w, q: q.q || q.keys[0].slice(1), ...(w === 'self' ? {} : { a: v ?? was?.a ?? (q.w === 'file' ? '' : q.a) }) }; if (w === 'cv') o = [...new Set([...names, x.a].filter(Boolean))]; if (o?.length && w !== 'self') x.o = o; if (q.m) x.m = 1; if (q.r) x.r = 1;
    const s = short.get(q) ?? was?.s; if (w === 'self') x.s = s ?? (q.r ? q.q.slice(0, 90) : ''); else if (s && !s.startsWith(FIX)) x.s = s; if (g ? g.draft && !mine : was?.d) x.d = 1; if (mine) x[was.e ? 'e' : 'u'] = 1; out.push(x);
  }
  // Earlier pages of a long form are not on screen now, but their answers are still needed next time.
  const all = [...old.filter((x) => !used.has(x)), ...out], first = !a.form || !old.length, url = F.openForms().find((x) => x.id === seen.form)?.url;
  D.patchDoc('applications', id, { answers: all, form: first ? url : a.form, ...(cv ? { cv } : {}) }); const r = await fill(seen.form, out.filter((x) => list(x.a).length), all); const left = finish(id, r, true);
  return { saved: out.length, form: seen.form, notFilled: r.bad.map((x) => ({ question: x.q, why: r.why.get(x) })), blank: out.filter((x) => x.w !== 'self' && !list(x.a).length).map((x) => (x.r ? 'REQUIRED: ' : '') + x.q), ...(kept.length ? { keptUserEdit: kept } : {}), leftForUser: left, note: 'Nothing has been submitted.' };
}

async function one(id, whole) {
  const a = need(id), who = { id, company: a.company }, set = (nextStep) => { D.patchDoc('applications', id, { nextStep, sent: '', before: '', events: [...(a.events || []), D.event(nextStep)] }); return { ...who, notFilled: nextStep }; };
  if (!a.form || !a.answers?.length) return { ...who, needs: 'No saved answers yet. Use open_form, then save_answers.', url: a.url };
  let form = F.findForm(a.form); const was = !!form; let seen;
  try { seen = was ? await F.readAll(form) : await F.openForm(a.form); form = seen.form; } catch (e) { return set('Stuck: the form did not open. ' + e.message.slice(0, 120)); }
  if (/password/.test(seen.stop || '')) return set(`Not filled in yet: ${a.company} needs you to sign in or create an account first.`); if (seen.stop) return set('Stuck: the site is checking for robots. Clear it in the open window, or apply there yourself.');
  const Q = await onScreen(form, a.answers); if (!Q) return { ...who, form, needs: 'None of the saved questions are on this page. It may have closed, or need Apply or Next pressed first; then call this again with whole_form.' };
  const todo = was && !whole ? a.answers.filter((x) => x.e) : a.answers.filter((x) => list(x.a).length), r = await fill(form, todo, a.answers), left = finish(id, r, !was || whole), fresh = Q.filter((q) => q.r && q.w !== 'self' && !a.answers.some((x) => find([q], x)) && !list(q.a).length && !q.keys.includes('#country'));
  return { ...who, form, was: was ? 'already open' : 'opened', filled: todo.length - r.bad.length - r.gone.length, ...(r.bad.length ? { problems: r.bad.map((x) => ({ question: x.q, why: r.why.get(x) })) } : {}), ...(r.gone.length ? { notOnThisPage: r.gone.map((x) => x.q) } : {}), ...(fresh.length ? { newQuestions: fresh.map((x) => x.q) } : {}), leftForUser: left };
}
// Three at a time, and a few per call so that no call runs for minutes.
export async function openAndFill(ids, whole) {
  const now = [...new Set(ids)].slice(0, 6), out = []; let i = 0; await Promise.all([0, 1, 2].map(async () => { while (i < now.length) { const id = now[i++]; out.push(await one(id, whole).catch((e) => ({ id, error: e.message }))); } }));
  return { forms: out, ...(ids.length > 6 ? { stillToDo: ids.slice(6) } : {}), note: 'Nothing has been submitted.' };
}
