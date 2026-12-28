// Fills application forms in a visible browser window. There is no way to submit from here:
// final buttons are refused, and submit events raised while a tool is acting are cancelled in the page.
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { at, settings } from './home.mjs';
import { attachment } from './files.mjs';

const FINAL = /\b(submit|send|finish|complete|confirm|finali[sz]e|quick apply|easy apply|1-click|one-click|soumettre|envoyer|postuler)\b/i;
const START = /^\s*(apply( now| here| manually| for this (job|role|position))?|start (your )?application|i'?m interested)\s*[!→>]*\s*$/i;
const NEXT = /^\s*(next|continue|save (and|&) (continue|next)|next step|suivant|continuer)\s*[→>]*\s*$/i;
const LEGAL = /\b(i (agree|accept|consent|certify|acknowledge)|terms|privacy (policy|notice|agreement)|consent|certify)\b/i;
let ctx, tabs = new Map(), n = 0;

let starting;
const browser = () => (ctx ? Promise.resolve(ctx) : (starting ??= launch().finally(() => { starting = null; })));
async function launch() {
  const channel = settings().browser || 'msedge';
  ctx = await chromium.launchPersistentContext(at('browser'), { channel, headless: !!process.env.SHORTLISTED_HEADLESS, viewport: null, args: ['--start-maximized'] }).catch((e) => { throw new Error(/already|in use|ProcessSingleton|exitCode=(0|21)|closed/i.test(e.message) ? 'The form browser is already open in another Claude session. Use that session, or close its window first.' : 'The browser could not start: ' + e.message.split('\n')[0]); });
  await ctx.addInitScript(guard); ctx.on('close', () => { ctx = null; tabs.clear(); }); return ctx;
}
function guard() {
  addEventListener('submit', (e) => { if (window.top.__deskActing || window.__deskActing) { e.preventDefault(); e.stopImmediatePropagation(); window.__deskBlocked = true; } }, true);
  const S = HTMLFormElement.prototype.submit; HTMLFormElement.prototype.submit = function () { if (window.__deskActing) { window.__deskBlocked = true; return; } return S.call(this); };
}
const each = (page, fn, a) => Promise.all(page.frames().map((f) => f.evaluate(fn, a).catch(() => null)));
async function acting(page, fn, on = true) {
  await each(page, (v) => { window.__deskActing = v; window.__deskBlocked = false; }, on);
  try { await fn(); await page.waitForTimeout(250); } finally { var hit = (await each(page, () => window.__deskBlocked)).some(Boolean); await each(page, () => { window.__deskActing = false; }); }
  if (hit) throw new Error('That would have submitted the form, so it was blocked. Only the user submits.');
}
function tab(id) { const p = tabs.get(id) || (id === undefined && [...tabs.values()].pop()); if (!p || p.isClosed()) throw new Error('No open form with that id. Open forms: ' + ([...tabs.keys()].join(', ') || 'none')); return p; }
const idOf = (p) => [...tabs].find(([, v]) => v === p)?.[0];

export async function openForm(url) {
  if (!/^https?:\/\//.test(url) || (/^http:/.test(url) && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url))) throw new Error('Only https links can be opened.');
  const c = await browser(), page = await c.newPage(), id = 'f' + ++n; tabs.set(id, page); page.on('popup', (p) => { tabs.set('f' + ++n, p); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => { throw new Error('The page did not load: ' + e.message.split('\n')[0]); });
  await settle(page); return readForm(id);
}
// Many job sites draw the page late, so wait until there is something to press or fill in.
async function settle(p) {
  await p.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => {});
  for (let i = 0; i < 24; i++) { const n = await each(p, () => { const deep = (root) => [...root.querySelectorAll('*')].flatMap((e) => [e, ...(e.shadowRoot ? deep(e.shadowRoot) : [])]); return deep(document).filter((e) => e.matches('input:not([type=hidden]),textarea,button,[role=button],a[role=button]') && e.getClientRects().length && !e.closest('header,nav,footer')).length; }); if (n.some((x) => x > 0)) return; await p.waitForTimeout(500); }
}
export const findForm = (url) => { const key = (u) => { try { const x = new URL(u); return x.host + x.pathname + (x.searchParams.get('token') || x.searchParams.get('gh_jid') || ''); } catch { return u; } }; return [...tabs].find(([, p]) => !p.isClosed() && key(p.url()) === key(url))?.[0]; };
export const rest = (id, ms) => tab(id).waitForTimeout(ms);
export const openForms = () => [...tabs].filter(([, p]) => !p.isClosed()).map(([id, p]) => ({ id, url: p.url() }));

// Lists what can be filled in. Each field gets a short ref that stays valid until the page changes.
function scan(k) {
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; }, tidy = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const deep = (sel, root = document) => [...root.querySelectorAll('*')].flatMap((e) => [...(e.matches(sel) ? [e] : []), ...(e.shadowRoot ? deep(sel, e.shadowRoot) : [])]);
  const byId = (i, e) => (i || '').split(/\s+/).map((x) => (e?.getRootNode()?.getElementById?.(x) || document.getElementById(x))?.innerText).filter(Boolean).join(' ');
  const label = (e) => tidy(byId(e.getAttribute('aria-labelledby'), e) || e.labels?.[0]?.innerText || e.getAttribute('aria-label') || e.closest('label')?.innerText || e.getRootNode().host?.getAttribute?.('label') || e.placeholder || e.name || '').slice(0, 260);
  const group = (e) => { const g = e.closest('fieldset,[role=radiogroup],[role=group]'); return tidy(g?.querySelector('legend')?.innerText || byId(g?.getAttribute('aria-labelledby'), g) || g?.getAttribute('aria-label') || (g ? '' : e.closest('li,.field,.application-question,[class*=question],[class*=field]')?.querySelector('label,.application-label,[class*=label]')?.innerText)).slice(0, 260); };
  const F = [], B = []; let i = 0;
  for (const e of deep('input,textarea,select,button,[role=combobox],[role=button],[role=checkbox],[role=radio],[contenteditable=true],a[href]')) {
    const type = (e.type || '').toLowerCase(), role = e.getAttribute('role'), file = type === 'file', check = ['checkbox', 'radio'].includes(type) || ['checkbox', 'radio'].includes(role); if (type === 'hidden' || (e.getAttribute('aria-hidden') === 'true' && !file) || (type === 'text' && e.tabIndex < 0 && role !== 'combobox') || e.name === 'g-recaptcha-response' || e.name === 'h-captcha-response') continue;
    if (!file && !vis(e) && !(check && e.labels?.[0] && vis(e.labels[0]))) continue; if (e.closest('nav,footer') && !e.closest('form')) continue;
    const btn = !check && role !== 'combobox' && (e.tagName === 'BUTTON' || role === 'button' || ['submit', 'button', 'image', 'reset'].includes(type) || e.tagName === 'A');
    const text = tidy(e.innerText || e.value || e.getAttribute('aria-label')).slice(0, 90); if (e.tagName === 'A' && !/apply|application|continue|next/i.test(text)) continue;
    const ref = k + 'e' + ++i; e.setAttribute('data-desk', ref);
    if (btn) { if (text) { const q = /^(yes|no|oui|non)$/i.test(text) ? group(e) : '', on = e.getAttribute('aria-pressed') === 'true' || /(^|[\s_-])(active|selected)/i.test(e.className); B.push({ ref, text, ...(q ? { question: q, ...(on ? { chosen: true } : {}) } : {}) }); } continue; }
    const f = { ref, id: e.id || undefined, name: e.name || undefined, kind: file ? 'file' : check ? type || role : e.tagName === 'SELECT' ? 'select' : role === 'combobox' || e.getAttribute('aria-haspopup') === 'listbox' ? 'choose' : e.tagName === 'TEXTAREA' || e.isContentEditable ? 'long text' : type || 'text', label: label(e) };
    const g = check || file || !f.label ? group(e) : ''; if (g && g !== f.label) f.question = g; if (e.required || e.getAttribute('aria-required') === 'true' || /\*\s*$|\(required\)/i.test(f.label + (g || ''))) f.required = true;
    if (type === 'password') f.kind = 'password'; else if (check) f.checked = e.checked ?? e.getAttribute('aria-checked') === 'true'; else if (file) f.value = [...(e.files || [])].map((x) => x.name).join(', '); else if (e.tagName === 'SELECT') { f.value = tidy(e.selectedOptions[0]?.text); f.options = [...e.options].map((o) => tidy(o.text)).filter(Boolean).slice(0, 60); } else f.value = tidy(e.value ?? e.innerText) || (f.kind === 'choose' ? tidy(e.closest('[class*=control]')?.querySelector('[class*=single-value],[class*=multi-value]')?.innerText) : '') || undefined;
    if (f.kind === 'choose' && (/\[\]$/.test(e.id) || e.closest('[class*=control]')?.querySelector('[class*=multi-value]'))) { f.many = true; f.values = [...e.closest('[class*=control]')?.querySelectorAll('[class*=multi-value__label]') || []].map((x) => tidy(x.innerText)); }
    if (e.getAttribute('aria-invalid') === 'true') f.error = tidy(byId(e.getAttribute('aria-errormessage') || e.getAttribute('aria-describedby'), e)).slice(0, 160) || 'marked invalid'; F.push(f);
  }
  const t = document.body?.innerText || ''; return { F, B, title: document.title, robot: /verify (that )?you are (a )?human|are you a robot|checking your browser|access is temporarily restricted|unusual activity|security check|automated \(bot\)/i.test(document.title + ' ' + t.slice(0, 3000)) };
}
// Adds the parts only the saved answers need; the tools leave them out to keep the listing short.
export async function readForm(id) { const r = await readAll(id); r.fields = r.fields.map(({ id: _i, name: _n, values, ...f }) => ({ ...f, ...(values?.length ? { value: values.join(', ') } : {}) })); return r; }
export async function readAll(id) {
  const p = tab(id), fr = p.frames(), R = (await Promise.all(fr.map((f, k) => f.evaluate(scan, 'f' + k).catch(() => null)))).filter(Boolean), fields = R.flatMap((r) => r.F), buttons = R.flatMap((r) => r.B).slice(0, 40);
  const stop = fields.some((f) => f.kind === 'password') ? 'This page asks for a password. Only the user signs in or creates an account. Tell them, then continue once they say it is done.' : R.some((x) => x.robot) && fields.length < 4 ? 'This page is checking for robots. Do not try to pass it. The user can clear it in the open window, then you can continue; otherwise they apply there themselves.' : undefined;
  const groups = {}; for (const f of fields) if (['radio', 'checkbox'].includes(f.kind)) { const k = f.question || f.label; groups[k] ||= f.checked; }
  return { form: idOf(p), url: p.url(), title: R[0]?.title, stop, fields, buttons, leftBlank: [...fields.filter((f) => !f.value && !['radio', 'checkbox', 'password'].includes(f.kind)).map((f) => f.label || f.question), ...Object.keys(groups).filter((k) => !groups[k])].filter(Boolean).slice(0, 60), unansweredRequired: fields.filter((f) => f.required && !f.value && !f.checked && !['radio', 'checkbox', 'password'].includes(f.kind)).map((f) => f.label || f.question) };
}
const locate = (p, ref) => { const m = String(ref).match(/^f(\d+)e\d+$/); const f = m && p.frames()[+m[1]]; if (!f) throw new Error('Unknown field ' + ref + '. Read the form again.'); return f.locator(`[data-desk="${ref}"]`); };
const same = (a, b) => a.toLowerCase().replace(/\s+/g, ' ').trim() === b.toLowerCase().replace(/\s+/g, ' ').trim();

async function choose(p, el, v) {
  const f = el.elementHandle().then((h) => h.ownerFrame()); const frame = await f; await el.scrollIntoViewIfNeeded().catch(() => {}); await el.click(); const typed = await el.evaluate((e) => ['INPUT', 'TEXTAREA'].includes(e.tagName) && !e.readOnly);
  const list = () => frame.locator('[role=option]:visible'); const texts = async () => (await list().allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  await list().first().waitFor({ timeout: 1500 }).catch(() => {}); let T = await texts(), pick = T.findIndex((t) => same(t, v));
  if (pick < 0 && typed) { await el.fill(v); await list().first().waitFor({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(700); T = await texts(); pick = T.findIndex((t) => same(t, v)); if (pick < 0) { const near = T.map((t, i) => [t, i]).filter(([t]) => t.toLowerCase().startsWith(v.toLowerCase())); if (near.length === 1) pick = near[0][1]; } }
  if (pick < 0) { if (typed) await el.fill('').catch(() => {}); await p.keyboard.press('Escape'); throw new Error(`"${v}" is not one of the choices. Choices: ${T.slice(0, 40).join(' | ') || 'none shown'}`); }
  await list().nth(pick).click(); return T[pick];
}
// The choices a drop-down offers, read by opening it. Long or search-as-you-type lists are left out.
export async function choices(id, ref) {
  const p = tab(id), el = locate(p, ref); let T = []; await acting(p, async () => { const fr = await (await el.elementHandle()).ownerFrame(); await el.click({ timeout: 3000 }); const o = fr.locator('[role=option]:visible'); await o.first().waitFor({ timeout: 1500 }).catch(() => {}); T = (await o.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean); await p.keyboard.press('Escape'); }).catch(() => {}); return T.length <= 60 ? T : [];
}
// Many sites swap the file box for the file's name once it is attached.
export const shows = async (id, text) => (await each(tab(id), (t) => document.body?.innerText.toLowerCase().includes(t), text.toLowerCase())).some(Boolean);
// Presses one choice of a question drawn as buttons, such as Yes or No. Only buttons that belong to a question count.
export async function pressChoice(id, ref) {
  const p = tab(id), b = (await readAll(id)).buttons.find((x) => x.ref === ref); if (!b?.question || FINAL.test(b.text) || LEGAL.test(b.question)) throw new Error('That is not a choice that can be pressed.');
  await acting(p, () => locate(p, ref).click({ timeout: 4000 }));
}
export async function unpick(id, ref, values) { const p = tab(id), c = locate(p, ref).locator('xpath=ancestor::*[contains(@class,"control")][1]'); await acting(p, async () => { for (const v of values) await c.locator('[class*=multi-value]').filter({ hasText: v }).locator('[class*=remove]').first().click({ timeout: 3000 }); }); }
// A few sites need real key presses before they accept a phone number or a place.
async function special(p, el, w, v, place) {
  if (w === 'place') { const city = v.split(',')[0]; await el.fill(''); await el.pressSequentially(city, { delay: 50 }); const o = p.locator('.dropdown-location,[role=option]').filter({ hasText: city }).first(); await o.waitFor({ timeout: 9000 }); return o.click(); }
  const c = p.locator('#country[role=combobox]'), land = String(place || '').split(',').pop().trim();
  if (land && (await c.count()) && !(await p.locator('[class*=control]:has(#country) [class*=single-value]').count())) await choose(p, c, land).catch(() => {});
  if (/recruitee/.test(p.url())) { await el.click(); await el.press('Control+a'); await el.press('Delete'); return el.pressSequentially(v.replace(/[^\d+]/g, ''), { delay: 30 }); }
  await el.fill(v); await el.blur().catch(() => {});
}
export async function fillForm(id, answers) {
  const p = tab(id), done = [], failed = [];
  for (const { ref, value, w, place } of answers) {
    try {
      const el = locate(p, ref); if (!(await el.count())) throw new Error('That field is gone. Read the form again.');
      const k = await el.evaluate((e) => ({ tag: e.tagName, type: (e.type || '').toLowerCase(), role: e.getAttribute('role'), pop: e.getAttribute('aria-haspopup'), text: (e.labels?.[0]?.innerText || e.closest('label')?.innerText || e.getAttribute('aria-label') || '').trim() }));
      if (k.type === 'password' || /social security|\bSIN\b|\bSSN\b|passport number|bank account|card number/i.test(k.text)) throw new Error('Left for the user: passwords, ID numbers and bank details are never filled in here.');
      const check = ['checkbox', 'radio'].includes(k.type) || ['checkbox', 'radio'].includes(k.role);
      if (check && LEGAL.test(k.text) && value !== false) throw new Error('Left for the user: agreements and consent boxes are theirs to tick.');
      let got = value;
      await acting(p, async () => {
        if (k.type === 'file') await el.setInputFiles(await attachment(String(value)));
        else if (check) { const on = await el.evaluate((e) => e.checked ?? e.getAttribute('aria-checked') === 'true'); if (on !== !!value) await el.click({ timeout: 3000 }).catch(() => el.evaluate((e) => (e.labels?.[0] || e).click())); }
        else if (k.tag === 'SELECT') { const o = await el.locator('option').allInnerTexts(), hit = o.find((t) => same(t, String(value))); if (!hit) throw new Error(`"${value}" is not one of the choices. Choices: ${o.map((t) => t.trim()).filter(Boolean).slice(0, 40).join(' | ')}`); await el.selectOption({ label: hit }); }
        else if (w === 'phone' || w === 'place') await special(p, el, w, String(value), place);
        else if (k.role === 'combobox' || k.pop === 'listbox') { if (Array.isArray(value)) { got = []; for (const v of value) got.push(await choose(p, el, v)); await p.keyboard.press('Escape'); } else got = await choose(p, el, String(value)); }
        else if (k.tag === 'BUTTON' || k.role === 'button') throw new Error('That is a button. Use click_form.');
        else { await el.fill(String(value)); await el.blur().catch(() => {}); }
      });
      done.push({ ref, value: got, plain: !w && k.type !== 'file' && k.role !== 'combobox' && k.pop !== 'listbox', check });
    } catch (e) { failed.push({ ref, why: e.message.split('\n')[0].slice(0, 1200) }); }
  }
  // Some forms clear or reformat an answer after another field changes, so read each one back.
  await p.waitForTimeout(200); const changed = [];
  for (const d of done) if (d.plain) { const now = await locate(p, d.ref).evaluate((e, c) => (c ? e.checked ?? e.getAttribute('aria-checked') === 'true' : e.tagName === 'SELECT' ? e.selectedOptions[0]?.text.trim() : e.value ?? e.innerText), d.check, { timeout: 2000 }).catch(() => undefined); if (d.check ? now !== !!d.value : now !== undefined && String(now).replace(/\W/g, '').toLowerCase() !== String(d.value).replace(/\W/g, '').toLowerCase()) changed.push({ ref: d.ref, asked: d.value, now }); }
  return { form: idOf(p), done: done.length, failed, ...(changed.length ? { didNotStick: changed } : {}), note: 'Nothing has been submitted.' };
}
export async function clickForm(id, ref) {
  const p = tab(id), el = locate(p, ref); if (!(await el.count())) throw new Error('That button is gone. Read the form again.');
  const t = await el.evaluate((e) => [e.innerText || e.value || '', e.getAttribute('aria-label') || '', e.title || '']), text = (t[0] || t[1] || t[2]).trim(), filled = (await readForm(idOf(p))).fields.some((f) => (f.value && !['select', 'file'].includes(f.kind)) || (f.kind === 'file' && f.value));
  const next = NEXT.test(text), start = START.test(text) && !filled; if (/^(accept|agree|allow|i agree|got it)\b/i.test(text)) throw new Error('Left for the user: accepting terms or cookies. Decline optional cookies if there is a button for it.');
  if (t.some((x) => FINAL.test(x)) || (/\bapply\b/i.test(text) && !start)) throw new Error(`"${text}" looks like the final button, so it was not pressed. Only the user submits.`);
  const before = p.url(); await acting(p, () => el.click({ timeout: 8000 }), !(next || start)); if (!p.isClosed()) await settle(p);
  const now = [...tabs.keys()].pop(); return { clicked: text, moved: p.isClosed() || p.url() !== before, ...(await readForm(p.isClosed() || now !== idOf(p) ? now : idOf(p))) };
}
export async function picture(id) { const p = tab(id), file = at('screenshots', `${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`); const data = await p.screenshot({ type: 'jpeg', quality: 55, fullPage: true, path: file, timeout: 20000 }); return { file, data }; }
// Plain text of a posting that only shows in a real browser.
export async function pageText(url) { const c = await browser(), p = await c.newPage(); try { await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); await p.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {}); return { title: await p.title(), txt: (await p.evaluate(() => (document.querySelector('main,article,[role=main]') || document.body).innerText)).slice(0, 16000) }; } finally { await p.close().catch(() => {}); } }
export async function closeForm(id) { await tab(id).close(); tabs.delete(id); return { closed: id }; }
