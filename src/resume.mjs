// Tailors a copy of a Word resume without changing its formatting, checks numbers against your facts, and makes the PDF.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import JSZip from 'jszip';
import { at, settings, today } from './home.mjs';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const PARA = /<w:p[ >](?:(?!<w:p[ >])[\s\S])*?<\/w:p>/g, TEXT = /<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g;
const words = (p) => [...p.matchAll(TEXT)].map((m) => un(m[1])).join('');

export function basePath(name) {
  const R = settings().resumes || {}, f = R[name]; if (!f) throw new Error(`No resume called "${name}". Settings has: ${Object.keys(R).join(', ') || 'none'}`);
  if (!fs.existsSync(f)) throw new Error('Resume file not found: ' + f); return f;
}
async function load(file) { const zip = await JSZip.loadAsync(fs.readFileSync(file)); return [zip, await zip.file('word/document.xml').async('string')]; }
export async function readResume(name) { const f = basePath(name), [, xml] = await load(f); return { name, file: f, lines: [...xml.matchAll(PARA)].map((m) => words(m[0])).filter((t) => t.trim()) }; }

// Replaces text inside one paragraph. The new words take the formatting of the first run they replace.
function replaceIn(p, find, put) {
  const T = [...p.matchAll(TEXT)].map((m) => ({ at: m.index, len: m[0].length, t: un(m[1]) })), all = T.map((x) => x.t).join(''), i = all.indexOf(find); if (i < 0) return null;
  let pos = 0, out = '', last = 0, placed = false; const end = i + find.length;
  for (const x of T) { const a = pos, b = pos + x.t.length; pos = b; let t = x.t; if (b > i && a < end) { const l = t.slice(0, Math.max(0, i - a)), r = t.slice(Math.min(t.length, end - a)); t = l + (placed ? '' : put) + r; placed = true; } out += p.slice(last, x.at) + `<w:t xml:space="preserve">${esc(t)}</w:t>`; last = x.at + x.len; }
  return out + p.slice(last);
}
const numbers = (t) => [...String(t).matchAll(/\d[\d,.]*\d|\d/g)].map((m) => m[0].replace(/,/g, ''));
// Numbers in new wording that appear in neither the original resume nor the facts file.
export function newNumbers(texts, known) { const K = new Set(numbers(known)); return [...new Set(texts.flatMap(numbers))].filter((n) => !K.has(n)); }

export async function tailor({ base, company, role = '', edits = [] }) {
  const src = basePath(base); let [zip, xml] = await load(src); const facts = settings().factsFile, known = [...xml.matchAll(PARA)].map((m) => words(m[0])).join('\n') + '\n' + (facts && fs.existsSync(facts) ? fs.readFileSync(facts, 'utf8') : '');
  const bad = newNumbers(edits.map((e) => e.replace), known); if (bad.length) throw new Error(`Not saved. These numbers are in neither the resume nor the facts file: ${bad.join(', ')}. Use only facts already on file, or ask the user.`);
  for (const e of edits) {
    if (!e.find) throw new Error('Every edit needs the exact text to find'); const hits = [...xml.matchAll(PARA)].filter((m) => words(m[0]).includes(e.find));
    if (hits.length !== 1) throw new Error(`Not saved. "${e.find.slice(0, 60)}" was found in ${hits.length} lines; it must match exactly one.`);
    const m = hits[0]; xml = xml.slice(0, m.index) + replaceIn(m[0], e.find, e.replace) + xml.slice(m.index + m[0].length);
  }
  zip.file('word/document.xml', xml);
  const slug = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 50), stem = path.basename(src, '.docx'), dir = at('resumes', `${today()} ${slug(company)} ${slug(role)}`.trim()); fs.mkdirSync(dir, { recursive: true });
  let docx = path.join(dir, stem + '.docx'), n = 2; while (fs.existsSync(docx)) docx = path.join(dir, `${stem} (${n++}).docx`);
  fs.writeFileSync(docx, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })); return { docx, ...(await toPdf(docx)) };
}
// Uses Word itself so the PDF looks exactly like the document. Word must be installed.
export function toPdf(docx, pdf = docx.replace(/\.docx$/i, '.pdf')) {
  const ps = `$ErrorActionPreference='Stop';$w=New-Object -ComObject Word.Application;try{$w.Visible=$false;$w.DisplayAlerts=0;$d=$w.Documents.Open($env:DESK_IN,$false,$true,$false);$d.ExportAsFixedFormat($env:DESK_OUT,17);$n=$d.ComputeStatistics(2);$d.Close([ref]$false);Write-Output "pages=$n"}finally{$w.Quit([ref]$false)}`;
  return new Promise((ok, no) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, DESK_IN: path.resolve(docx), DESK_OUT: path.resolve(pdf) }, timeout: 90000, windowsHide: true }, (e, out, err) => (e ? no(new Error('Word could not make the PDF: ' + (err || e.message).trim().slice(0, 300))) : ok({ pdf, pages: +(out.match(/pages=(\d+)/)?.[1] || 0) }))));
}
// The PDF to attach: re-made whenever the Word file is newer, so hand edits are always included. Your files are not overwritten.
export async function currentPdf(name) {
  const f = basePath(name), beside = f.replace(/\.docx$/i, '.pdf'), mine = at('resumes', path.basename(beside)), t = fs.statSync(f).mtimeMs;
  for (const p of [beside, mine]) if (fs.existsSync(p) && fs.statSync(p).mtimeMs >= t) return { pdf: p, fresh: true };
  return { ...(await toPdf(f, mine)), fresh: true };
}
// Only resumes may be attached to a form.
export async function attachable(p) {
  const f = fs.realpathSync(path.resolve(p)), ok = [at('resumes'), ...Object.values(settings().resumes || {}).map((r) => path.dirname(r))].filter((d) => fs.existsSync(d)).map((d) => fs.realpathSync(d));
  const extra = Object.values(settings().documents || {}).filter((a) => fs.existsSync(a)).map((a) => fs.realpathSync(a).toLowerCase());
  if (!/\.(pdf|docx)$/i.test(f) || !(ok.some((d) => f.toLowerCase().startsWith(d.toLowerCase() + path.sep)) || extra.includes(f.toLowerCase()))) throw new Error('Only resumes, and documents saved in the profile, such as a transcript, can be attached.'); return f;
}
