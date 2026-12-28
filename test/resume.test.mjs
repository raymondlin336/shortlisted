import { docx, home, setup } from './home.mjs';
import { attachment } from '../src/files.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import * as R from '../src/resume.mjs';

const cv = path.join(home, 'Main CV.docx'), facts = path.join(home, 'facts.md');
await docx(cv, [[['Sam Lee', 1]], [['Built a ', 0], ['Python', 1], [' tool used by 40 people', 0]], [['Other line', 0]]]); fs.writeFileSync(facts, 'Tests: 120'); setup({ resumes: { Main: cv }, factsFile: facts });
const xml = async (f) => (await JSZip.loadAsync(fs.readFileSync(f))).file('word/document.xml').async('string');

test('reads lines', async () => assert.deepEqual((await R.readResume('Main')).lines, ['Sam Lee', 'Built a Python tool used by 40 people', 'Other line']));
test('refuses numbers that are not on file, and unclear matches', async () => { await assert.rejects(R.tailor({ base: 'Main', company: 'A', edits: [{ find: 'Other line', replace: 'Saved 75% of time' }] }), /75/); await assert.rejects(R.tailor({ base: 'Main', company: 'A', edits: [{ find: 'line that is not there', replace: 'x' }] }), /0 lines/); assert.equal(fs.existsSync(path.join(home, 'resumes')) && fs.readdirSync(path.join(home, 'resumes')).length, 0); });
test('makes a one-page PDF, keeps bold, leaves the original alone', { skip: process.platform !== 'win32' && 'needs Word' }, async () => {
  const before = fs.readFileSync(cv), r = await R.tailor({ base: 'Main', company: 'A/B: Co', role: 'Dev', edits: [{ find: 'Built a Python tool', replace: 'Built a tested Python tool & 120 tests' }] }); const x = await xml(r.docx);
  assert.equal(r.pages, 1); assert.ok(fs.statSync(r.pdf).size > 1000); assert.match(x, /&amp; 120 tests/); assert.match(x, /<w:b\/>/); assert.ok(before.equals(fs.readFileSync(cv))); assert.equal((await R.readResume('Main')).lines[1], 'Built a Python tool used by 40 people'); assert.ok(await attachment(r.pdf));
});
