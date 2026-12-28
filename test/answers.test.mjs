import { docx, home, setup } from './home.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as D from '../src/db.mjs';

let srv, url, posts = 0, F, A, files; const cv = path.join(home, 'cv', 'Sam CV.docx'), app = () => D.getDoc('applications', 'acme'), ans = (q) => app().answers.find((x) => x.q.startsWith(q));
before(async () => {
  fs.mkdirSync(path.dirname(cv)); await docx(cv, [[['Hello']]]); fs.writeFileSync(cv.replace('.docx', '.pdf'), 'pdf'); fs.writeFileSync(path.join(home, 'my grades.pdf'), 'grades'); setup({ resumes: { Main: cv } });
  srv = http.createServer((q, r) => { if (q.method === 'POST' || q.url.includes('submitted')) posts++; r.setHeader('content-type', 'text/html'); r.end(q.url === '/login' ? '<label>Password <input type=password></label>' : fs.readFileSync(new URL('./answers.html', import.meta.url), 'utf8') + (q.url === '/reload' ? '<script>if(!sessionStorage.r)document.querySelector("[name=name]").addEventListener("change",()=>{sessionStorage.r=1;setTimeout(()=>location.reload(),60)})</script>' : q.url === '/vanish' ? '<script>document.querySelector("[name=name]").addEventListener("change",()=>setTimeout(()=>document.body.innerHTML="Error",60))</script>' : '')); }); await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${srv.address().port}/apply`;
  F = await import('../src/form.mjs'); A = await import('../src/answers.mjs'); files = await import('../src/files.mjs'); files.saveDocument('Transcript', path.join(home, 'my grades.pdf'));
  D.setDoc('applications', 'acme', { company: 'Acme', role: 'Intern', status: 'Approved', url, sent: 'x', nextStep: 'Claude is filling it in', events: [] });
});
after(async () => { for (const { id } of F.openForms()) await F.closeForm(id); srv.close(); setTimeout(() => process.exit(), 300).unref(); });
const state = async () => Object.fromEntries(A.questions(await F.readAll(F.openForms().at(-1).id)).map((q) => [q.q.replace(/ ?[*?]? ?\*?$/, ''), q.a]));

test('saves every question and types the answers in', async () => {
  const f = await F.openForm(url), r = (l) => (f.fields.find((x) => x.label.startsWith(l)) || f.buttons.find((b) => b.text === l)).ref, no = f.fields.find((x) => x.label === 'No').ref;
  const out = await A.saveAnswers({ id: 'acme', form: f.form, cv: 'Main', answers: [['Full', 'Sam'], ['Phone', '+1 416 555 0100'], ['Why', 'Because'], ['Country', 'Canada'], ['Toronto', true], ['Austin', true], ['Skill', 'Backend'], ['Resume', 'Main'], ['Transcript', 'Transcript']].map(([l, value]) => ({ ref: r(l), value, draft: l === 'Why' })).concat([{ ref: no, value: true }, { ref: f.buttons.find((b) => b.question && b.text === 'Yes').ref, value: 'Yes' }]), for_user: [{ ref: r('I agree'), short: 'The privacy box' }] });
  assert.deepEqual(out.notFilled, []); assert.ok(out.blank.some((b) => b.startsWith('REQUIRED: Favourite tool'))); assert.equal(app().form, url); assert.match(app().nextStep, /^Form filled in, not submitted\./); assert.equal(app().sent, ''); assert.equal(app().cv, 'Main');
  assert.deepEqual(ans('Which offices').a, ['Toronto', 'Austin']); assert.equal(ans('Do you need').a, 'No'); assert.deepEqual(ans('Skill').o, ['Backend', 'Frontend']); assert.equal(ans('I agree').w, 'self'); assert.equal(ans('I agree').s, 'The privacy box'); assert.equal(ans('Why').d, 1); assert.equal(ans('Resume').w, 'cv');
  const s = await state(); assert.equal(s['Are you a student'], 'Yes'); assert.equal(s['Skill area'], 'Backend'); assert.equal(s.Transcript, 'my grades.pdf'); assert.deepEqual(s['I agree to the privacy policy'], []);
});
test('an open form only gets the answers the user edited', async () => {
  const id = F.openForms()[0].id, name = (await F.readForm(id)).fields.find((x) => x.label.startsWith('Full')).ref; await F.fillForm(id, [{ ref: name, value: 'Typed by hand' }]);
  D.patchDoc('applications', 'acme', { answers: app().answers.map((x) => (x.q.startsWith('Why') ? { ...x, a: 'My words', e: 1, d: undefined } : x)) });
  const r = (await A.openAndFill(['acme'])).forms[0]; assert.equal(r.was, 'already open'); assert.equal(r.filled, 1); const s = await state(); assert.equal(s['Full name'], 'Typed by hand'); assert.equal(s['Why us'], 'My words'); assert.equal(ans('Why').e, undefined);
});
test('a closed form is opened and filled in again, and user edits survive', async () => {
  await F.closeForm(F.openForms()[0].id); const r = (await A.openAndFill(['acme'])).forms[0]; assert.equal(r.was, 'opened'); assert.equal(r.problems, undefined); assert.equal(r.notOnThisPage, undefined); const s = await state(); assert.equal(s['Full name'], 'Sam'); assert.equal(s['Why us'], 'My words'); assert.deepEqual(s['Which offices'], ['Toronto', 'Austin']); assert.equal(s['Do you need sponsorship'], 'No');
  const f = await F.readForm(r.form), w = await A.saveAnswers({ id: 'acme', form: r.form, answers: [{ ref: f.fields.find((x) => x.label.startsWith('Why')).ref, value: 'Claude again' }] }); assert.deepEqual(w.keptUserEdit, ['Why us?']); assert.equal(ans('Why').a, 'My words');
});
test('an answer that cannot go in is handed to the user', async () => {
  D.patchDoc('applications', 'acme', { answers: app().answers.map((x) => (x.q.startsWith('Country') ? { ...x, a: 'France', e: 1 } : x)) }); const r = (await A.openAndFill(['acme'])).forms[0]; assert.match(r.problems[0].why, /Canada/); assert.match(ans('Country').s, /yourself/);
});
test('sign-ins, finished applications and missing answers are left alone', async () => {
  D.setDoc('applications', 'l', { company: 'Lock', status: 'Approved', form: url.replace('apply', 'login'), answers: [{ k: '@x', w: 'text', q: 'X', a: 'y' }], events: [] }); D.setDoc('applications', 'done', { company: 'Done', status: 'Applied', form: url, answers: [{}] }); D.setDoc('applications', 'new', { company: 'New', status: 'Approved', url });
  const r = Object.fromEntries((await A.openAndFill(['l', 'done', 'new'])).forms.map((x) => [x.id, x])); assert.match(D.getDoc('applications', 'l').nextStep, /^Not filled in yet: Lock needs you to sign in/); assert.match(r.done.error, /already Applied/); assert.match(r.new.needs, /save_answers/); assert.equal(posts, 0);
});
test('a form that reloads halfway is filled in again, one that vanishes is not called filled in', async () => {
  const put = (id, p) => D.setDoc('applications', id, { company: id, status: 'Approved', form: url.replace('apply', p), nextStep: 'Claude is filling it in', answers: [{ k: '@name', w: 'text', q: 'Full name *', a: 'Sam' }, { k: '#why', w: 'area', q: 'Why us?', a: 'Because' }], events: [] }); put('re', 'reload'); put('va', 'vanish');
  const r = Object.fromEntries((await A.openAndFill(['re', 'va'])).forms.map((x) => [x.id, x])); assert.equal(r.re.problems, undefined); const f = await F.readForm(r.re.form); assert.equal(f.fields.find((x) => x.label.startsWith('Why')).value, 'Because'); assert.equal(f.fields.find((x) => x.label.startsWith('Full')).value, 'Sam'); assert.ok(r.va.error || r.va.needs); assert.doesNotMatch(D.getDoc('applications', 'va').nextStep, /^Form filled/);
});
test('only resumes and saved documents can be attached', async () => { fs.writeFileSync(path.join(home, 'secret.txt'), 'x'); await assert.rejects(files.attachment(path.join(home, 'secret.txt'))); await assert.rejects(files.attachment('../settings.json')); await assert.rejects(files.attachment(path.join(home, 'my grades.pdf'))); assert.equal((await files.attachment('transcript')).name, 'my grades.pdf'); });
