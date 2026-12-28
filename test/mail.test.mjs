import { home, setup } from './home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as D from '../src/db.mjs';
import { mailQuery, mailState, record, askMail } from '../src/mail.mjs';
import { importDocs } from '../src/import.mjs';

setup({ trackEmailsFrom: '2027-01-05' });
const add = (id, company, role, status = 'Approved') => D.setDoc('applications', id, { company, role, status, sent: 'x', nextStep: 'Form filled in, not submitted.', events: [{ date: '2027-01-04', text: 'Approved', source: 'You' }] });
add('a', 'Acme', 'Software Engineer Intern'); add('b', 'Bolt (Canada)', 'Data Intern', 'Applied'); add('c1', 'Core Labs', 'Machine Learning Intern'); add('c2', 'Core Labs', 'Web Developer Intern'); add('d', 'Duo', 'Intern');
const mail = (id, from_address, subject, text = '', date = '2027-01-06T15:00:00Z') => ({ id, date, from_address, subject, text });

test('confirmation emails mark the right application, once', () => {
  askMail(); assert.equal(mailState().asked, true);
  const L = [mail('1', 'no-reply@acme.com', 'Thank you for applying to Acme'), mail('2', 'jobs@ats.example', 'Bolt: application received'), mail('3', 'hr@corelabs.example', 'Thanks for applying', 'Core Labs has received your application'),
    mail('4', 'x@duo.example', 'Your Duo security code', 'thank you for applying'), mail('5', 'x@duo.example', 'Complete your application', 'Thank you for applying to Duo'), mail('6', 'x@news.example', 'Ten jobs for you'), mail('7', 'a@duo.example', 'Thank you for applying to Duo', '', '2027-01-02T15:00:00Z')];
  const r = record(L); assert.deepEqual(r.marked, ['Acme: Software Engineer Intern']); assert.deepEqual(r.confirmed, ['Bolt (Canada): Data Intern']); assert.equal(r.unclear.length, 1); assert.equal(r.unclear[0].couldBe.length, 2);
  const a = D.getDoc('applications', 'a'); assert.equal(a.status, 'Applied'); assert.equal(a.appliedOn, '2027-01-06'); assert.equal(a.nextStep, ''); assert.equal(D.getDoc('applications', 'd').status, 'Approved'); assert.deepEqual(mailState().unclear, ['Core Labs']); assert.equal(mailState().asked, false);
  const again = record([L[0], mail('3', 'hr@corelabs.example', 'Thanks for applying', 'Core Labs has received your application for Web Developer Intern')]); assert.deepEqual(again.marked, ['Core Labs: Web Developer Intern']); assert.equal(D.getDoc('applications', 'a').events.length, 2); assert.equal(D.getDoc('applications', 'c1').status, 'Approved');
  assert.match(mailQuery().gmailSearch, /^after:\d{4}\/\d\d\/\d\d /);
});
test('importing again follows deletions but keeps local changes', () => {
  const f = path.join(home, 'n.txt'), w = (o) => fs.writeFileSync(f, Object.entries(o).map(([id, text]) => JSON.stringify({ notice: 'n', id, data: { text } })).join('\n'));
  w({ x: 'one', y: 'two' }); assert.deepEqual(importDocs('notes', f), { added: 2, kept: 0, removed: 0 }); D.patchDoc('notes', 'x', { text: 'mine' }); w({ z: 'three' }); assert.deepEqual(importDocs('notes', f), { added: 1, kept: 0, removed: 1 }); assert.equal(D.getDoc('notes', 'x').text, 'mine');
  fs.writeFileSync(f, ''); assert.throws(() => importDocs('notes', f)); assert.ok(D.getDoc('notes', 'z'));
});
