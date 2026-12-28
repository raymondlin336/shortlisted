// Matches "we received your application" emails to applications. Claude fetches the mail through the user's own
// connector and passes it in; nothing here reads a mailbox.
import * as D from './db.mjs';
import { settings } from './home.mjs';

const OK = /thank(s| you) for (applying|your application|submitting)|(received|submitted) your( [\w.&'’-]+){0,3} application|your( [\w.&'’-]+){0,3} application (has been|was) (successfully )?(received|submitted)|application received|confirms? (that )?(we|your)[^.]{0,40}(application|applied)|^your application (for|to) /i;
const NOT = /security code|verification code|verify your|(complete|finish|continue|resume) your|incomplete|unfinished|reminder/i;
const names = (c) => [c.replace(/\(.*?\)/g, ''), ...[...c.matchAll(/\((.*?)\)/g)].map((m) => m[1])].map((x) => x.replace(/\b(canada|inc|corp|technologies)\b\.?/gi, '').trim()).filter((x) => x.length > 1);
const from = (a, m) => names(a.company || '').some((n) => new RegExp('(^|[^A-Za-z0-9])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^A-Za-z0-9])').test(`${m.from_name || ''} ${m.subject} ${m.text || ''}`) || (n.length > 3 && (m.from_address || '').toLowerCase().split('@')[1]?.split('.').includes(n.toLowerCase().replace(/\s/g, ''))));
const words = (t) => new Set(t.toLowerCase().match(/[a-z]{2,}/g) || []);
// With several roles at one company, picks the one whose own title words appear in the email; null when unclear.
export function which(C, text) {
  if (C.length < 2) return C[0]; const T = words(text), W = C.map((a) => words(a.role)), pts = W.map((w) => [...w].filter((x) => T.has(x) && !W.every((v) => v.has(x))).length), top = Math.max(...pts);
  return top && pts.filter((p) => p === top).length === 1 ? C[pts.indexOf(top)] : null;
}
const day = (d) => { const x = new Date(d); if (Number.isNaN(+x)) throw new Error('Not a date: ' + d); return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

// What to search for, so that the same mail is not read over and over.
export function mailQuery() {
  const s = settings(), last = +(D.getMeta('mailAt') || 0), start = Math.max(Date.now() - 45 * 864e5, s.trackEmailsFrom ? Date.parse(s.trackEmailsFrom + 'T12:00') : 0, last ? last - 3 * 864e5 : 0);
  return { gmailSearch: `after:${day(start).replace(/-/g, '/')} (application OR applying OR applied) -in:sent`, lastChecked: last ? new Date(last).toISOString() : null };
}
export function record(emails) {
  const since = settings().trackEmailsFrom || '', out = { marked: [], confirmed: [], unclear: [], notConfirmations: [] };
  D.tx(() => {
    for (const m of [...emails].sort((a, b) => a.date.localeCompare(b.date))) {
      const on = day(m.date), A = D.listDocs('applications'); if ((since && on < since) || A.some((a) => a.mailId === m.id)) continue;
      if (NOT.test(m.subject) || !(OK.test(m.subject) || OK.test(m.text || ''))) { out.notConfirmations.push({ id: m.id, subject: m.subject }); continue; }
      const C = A.filter((a) => !a.mailId && ['Approved', 'Ready to submit', 'Applied'].includes(a.status) && from(a, m) && (a.events?.[0]?.date || '') <= on); if (!C.length) { out.notConfirmations.push({ id: m.id, subject: m.subject }); continue; }
      const a = which(C, m.subject + ' ' + (m.text || '')); if (!a) { out.unclear.push({ id: m.id, company: C[0].company, couldBe: C.map((c) => ({ id: c.id, role: c.role })) }); continue; }
      const was = a.status === 'Applied'; D.patchDoc('applications', a.id, { mailId: m.id, events: [...(a.events || []), { date: on, text: was ? 'Confirmation email received' : 'Submitted', source: 'Gmail' }], ...(was ? {} : { status: 'Applied', appliedOn: on, nextStep: '', sent: '' }) });
      out[was ? 'confirmed' : 'marked'].push(`${a.company}: ${a.role}`);
    }
    D.setMeta('mailAt', Date.now()); D.setMeta('mailAsked', ''); D.setMeta('mailUnclear', JSON.stringify([...new Set(out.unclear.map((u) => u.company))]));
  });
  out.noConfirmationYet = D.listDocs('applications').filter((a) => a.status === 'Applied' && !a.mailId).map((a) => `${a.company}: ${a.role}`); return out;
}
export const mailState = () => ({ at: +(D.getMeta('mailAt') || 0), asked: !!D.getMeta('mailAsked'), unclear: JSON.parse(D.getMeta('mailUnclear') || '[]') });
export const askMail = () => D.setMeta('mailAsked', '1');
