// Files the user stores under Preferences, Documents (transcript, resumes and so on). Kept in the data folder.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import * as D from './db.mjs';
import { at, ensureHome, settings, today } from './home.mjs';
import { currentPdf } from './resume.mjs';

export const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8', csv: 'text/plain; charset=utf-8', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
const GROUP = 'Documents', ID = /^[\w-]{8,64}$/, ext = (n) => path.extname(String(n)).slice(1).toLowerCase();

export function storeFile(buf, name, id = randomBytes(16).toString('hex')) {
  const e = ext(name); if (!TYPES[e]) throw new Error('That kind of file cannot be stored. Use a PDF, Word, image or text file.'); if (!buf.length) throw new Error('That file is empty.'); if (!ID.test(id)) throw new Error('Bad file id');
  ensureHome(); fs.writeFileSync(at('documents', `${id}.${e}`), buf); return { id, sizeBytes: buf.length, contentType: TYPES[e].split(';')[0] };
}
export function filePath(id) { if (!ID.test(id || '')) return null; ensureHome(); const f = fs.readdirSync(at('documents')).find((x) => x.startsWith(id + '.')); return f ? at('documents', f) : null; }
export const deleteFile = (id) => { const f = filePath(id); if (f) fs.unlinkSync(f); };
export const documents = () => D.listDocs('preferences').filter((p) => p.group === GROUP).map((p) => ({ id: p.id, name: p.label, file: p.file?.name, added: p.file?.at, path: p.file && filePath(p.file.id), note: p.value || undefined }));

// Copies a file into the documents, replacing the one with the same name.
export function saveDocument(name, from, note) {
  if (!fs.existsSync(from)) throw new Error('File not found: ' + from); const f = storeFile(fs.readFileSync(from), from), old = D.listDocs('preferences').find((p) => p.group === GROUP && p.label.toLowerCase() === name.toLowerCase());
  const doc = D.setDoc('preferences', old?.id || randomBytes(8).toString('hex'), { group: GROUP, label: name, value: '', order: 50, ...old, ...(note === undefined ? {} : { value: note }), updated: today(), file: { id: f.id, name: path.basename(from), size: f.sizeBytes, type: f.contentType, at: today() } });
  if (old?.file) deleteFile(old.file.id); return { saved: doc.label, file: doc.file.name };
}

const real = (p) => fs.realpathSync(path.resolve(p));
// What may be attached to a form: a resume by name, a document by name, or a PDF or Word file in a resume folder. Nothing else on the computer.
export async function attachment(v) {
  const s = String(v), R = settings().resumes || {}; if (R[s]) return (await currentPdf(s)).pdf;
  const d = documents().find((x) => x.path && [x.name, x.file, x.path].some((n) => n.toLowerCase() === s.toLowerCase())); if (d) return { name: d.file, mimeType: TYPES[ext(d.file)]?.split(';')[0] || 'application/octet-stream', buffer: fs.readFileSync(d.path) };
  const f = [at('resumes', s), path.resolve(s)].find((x) => fs.existsSync(x)), dirs = [at('resumes'), ...Object.values(R).map((r) => path.dirname(r))].filter((x) => fs.existsSync(x)).map(real);
  if (f && /\.(pdf|docx)$/i.test(f) && dirs.some((x) => real(f).toLowerCase().startsWith(x.toLowerCase() + path.sep))) return real(f);
  throw new Error('Only resumes and saved documents can be attached. Saved: ' + ([...Object.keys(R), ...documents().filter((x) => x.path).map((x) => x.name)].join(', ') || 'none'));
}
export const attachName = (a) => (typeof a === 'string' ? path.basename(a) : a.name);
