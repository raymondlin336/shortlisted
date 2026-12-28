// Personal data lives outside the repository, in ~/.shortlisted unless SHORTLISTED_HOME says otherwise.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HOME = path.resolve(process.env.SHORTLISTED_HOME || path.join(os.homedir(), '.shortlisted'));
export const at = (...p) => path.join(HOME, ...p);
export const SETTINGS = at('settings.json');

export function ensureHome() {
  for (const d of ['', 'resumes', 'documents', 'screenshots']) fs.mkdirSync(at(d), { recursive: true });
  if (!fs.existsSync(SETTINGS)) fs.copyFileSync(path.join(ROOT, 'examples', 'settings.json'), SETTINGS);
}

export function settings() {
  ensureHome();
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'settings.json'), 'utf8'));
  return { ...base, ...JSON.parse(fs.readFileSync(SETTINGS, 'utf8')) };
}

export function saveSettings(patch) {
  const next = { ...settings(), ...patch };
  fs.writeFileSync(SETTINGS + '.tmp', JSON.stringify(next, null, 2) + '\n');
  fs.renameSync(SETTINGS + '.tmp', SETTINGS);
  return next;
}

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Batches are named by the Monday of their week.
export const monday = (iso = today()) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
