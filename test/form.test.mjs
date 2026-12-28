import { docx, home, setup } from './home.mjs';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

let srv, url, posts = 0, F, form; const cv = path.join(home, 'cv', 'cv.docx'), secret = path.join(home, 'secret.txt');
before(async () => {
  fs.mkdirSync(path.dirname(cv)); await docx(cv, [[['Hello']]]); fs.writeFileSync(secret, 'x'); fs.writeFileSync(path.join(home, 'grades.pdf'), 'x'); setup({ resumes: { Main: cv } }); (await import('../src/files.mjs')).saveDocument('Transcript', path.join(home, 'grades.pdf'));
  srv = http.createServer((q, r) => { if (q.method === 'POST' || q.url.includes('submitted')) posts++; r.setHeader('content-type', 'text/html'); r.end(q.url === '/check' ? '<h1>Security Check</h1><label><input type=checkbox>Verify you are human</label>' : fs.readFileSync(new URL('./form.html', import.meta.url))); }); await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${srv.address().port}/`;
  F = await import('../src/form.mjs'); form = await F.openForm(url);
});
after(async () => { for (const { id } of F.openForms()) await F.closeForm(id); srv.close(); setTimeout(() => process.exit(), 300).unref(); });
const ref = (r, l) => (r.fields.find((f) => f.label.startsWith(l)) || r.buttons.find((b) => b.text.startsWith(l))).ref;

test('lists fields, questions and choices', () => { const c = form.fields.find((f) => f.label.startsWith('Country')); assert.deepEqual(c.options, ['Select', 'Canada', 'United States']); assert.equal(form.fields.find((f) => f.label === 'No').question, 'Do you need sponsorship?'); assert.equal(form.unansweredRequired.length, 2); });
test('fills text, lists, search boxes, options and a resume', async () => {
  const r = await F.fillForm(form.form, [{ ref: ref(form, 'First'), value: 'Sam' }, { ref: ref(form, 'Email'), value: 'sam@example.com' }, { ref: ref(form, 'Country'), value: 'Canada' }, { ref: ref(form, 'No'), value: true }, { ref: ref(form, 'School'), value: 'University of Toronto' }, { ref: ref(form, 'Resume'), value: cv }]);
  assert.deepEqual(r.failed, []); const now = await F.readForm(form.form), v = (l) => now.fields.find((f) => f.label.startsWith(l)); assert.equal(v('First').value, 'Sam'); assert.equal(v('Country').value, 'Canada'); assert.equal(v('School').value, 'University of Toronto'); assert.equal(v('Resume').value, 'cv.docx'); assert.equal(v('No').checked, true); assert.equal(now.unansweredRequired.length, 0);
});
test('a choice that is not offered is reported, not guessed', async () => { const r = await F.fillForm(form.form, [{ ref: ref(form, 'Country'), value: 'France' }, { ref: ref(form, 'School'), value: 'Harvard' }]); assert.equal(r.failed.length, 2); assert.match(r.failed[0].why, /Canada/); });
test('leaves consent, ID numbers and other files to the user', async () => { const r = await F.fillForm(form.form, [{ ref: ref(form, 'I agree'), value: true }, { ref: ref(form, 'Social'), value: '123' }, { ref: ref(form, 'Resume'), value: secret }]); assert.equal(r.failed.length, 3); assert.equal((await F.readForm(form.form)).fields.find((f) => f.label.startsWith('I agree')).checked, false); });
test('reports an answer the form cleared, and blanks left', async () => { const r = await F.fillForm(form.form, [{ ref: ref(form, 'City'), value: 'Toronto' }, { ref: ref(form, 'Country'), value: 'United States' }]); assert.deepEqual(r.failed, []); assert.equal(r.didNotStick.length, 1); assert.equal(r.didNotStick[0].asked, 'Toronto'); assert.ok((await F.readForm(form.form)).leftBlank.some((l) => l.startsWith('City'))); });
test('attaches a saved document', async () => { const now = await F.readForm(form.form); assert.deepEqual((await F.fillForm(form.form, [{ ref: ref(now, 'Resume'), value: 'Transcript' }])).failed, []); });
test('refuses the submit button', async () => { await assert.rejects(F.clickForm(form.form, ref(form, 'Submit')), /Only the user submits/); assert.equal(posts, 0); });
test('blocks a button or field that submits without saying so', async () => { await assert.rejects(F.clickForm(form.form, ref(form, 'Check answers')), /blocked/); const now = await F.readForm(form.form); const r = await F.fillForm(form.form, [{ ref: ref(now, 'Referral'), value: 'x' }]); assert.match(r.failed[0]?.why || '', /blocked/); assert.equal(posts, 0); });
test('ordinary buttons and Next work', async () => { const a = await F.clickForm(form.form, ref(await F.readForm(form.form), 'Add another')); assert.ok(a.fields.some((f) => f.label === 'Link')); const b = await F.clickForm(form.form, ref(a, 'Next')); assert.equal(b.title, 'Page 2'); assert.equal(posts, 0); });
test('takes a picture', async () => { const p = await F.picture(form.form); assert.ok(p.data.length > 5000); });
test('stops at a robot check, and opens several forms at once', async () => { const [a, b] = await Promise.all([F.openForm(url + 'check'), F.openForm(url)]); assert.match(a.stop, /robots/); assert.equal(b.stop, undefined); });
