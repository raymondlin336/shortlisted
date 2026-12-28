// Matches "we received your application" emails to applications. Claude fetches the mail through the user's own
// connector and passes it in; nothing here reads a mailbox.
import * as D from './db.mjs';
import { settings } from './home.mjs';

const OK = /thank(s| you) for (applying|your application|submitting)|(received|submitted) your( [\w.&'’-]+){0,3} application|your( [\w.&'’-]+){0,3} application (has been|have been|was) (successfully )?(received|submitted)|your application (for|to) [^.!?]{1,140} (has been|have been|was) (successfully )?(received|submitted)|application received|confirms? (that )?(we|your)[^.]{0,40}(application|applied)|^your application (for|to) /i;
const NOT = /security code|verification code|verify your|(complete|finish|continue|resume) your|incomplete|unfinished|reminder/i;
// Emails that ask for something more, by subject and by text.
const ACT = /(complete|finish|submit) (your|the|this)|action (is )?(required|needed)|next steps?\b|(online|coding|technical|skills) (assessment|challenge|test)|hackerrank|codesignal|additional (form|information|questions)/i;
const ACT2 = /action (is )?(required|needed)|to complete your application|please (also )?(complete|submit|fill)|(online|coding|technical) (assessment|challenge)/i, LOGIN = /security code|verification code|verify your|log ?in|sign ?in|password/i;
const names = (c) => [c.replace(/\(.*?\)/g, ''), ...[...c.matchAll(/\((.*?)\)/g)].map((m) => m[1])].map((x) => x.replace(/\b(canada|inc|corp|technologies)\b\.?/gi, '').trim()).filter((x) => x.length > 1);
const from = (a, m) => names(a.company || '').some((n) => new RegExp('(^|[^A-Za-z0-9])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^A-Za-z0-9])').test(`${m.from_name || ''} ${m.subject} ${m.text || ''}`) || (n.length > 3 && (m.from_address || '').toLowerCase().split('@')[1]?.split('.').includes(n.toLowerCase().replace(/\s/g, ''))));
const words = (t) => new Set(t.toLowerCase().match(/[a-z]{2,}/g) || []);
// With several roles at one company, picks the one whose own title words appear in the email; null when unclear.
export function which(C, text) {
  if (C.length < 2) return C[0]; const T = words(text), W = C.map((a) => words(a.role)), pts = W.map((w) => [...w].filter((x) => T.has(x) && !W.every((v) => v.has(x))).length), top = Math.max(...pts);
  return top && pts.filter((p) => p === top).length === 1 ? C[pts.indexOf(top)] : null;
}
const roleIn = (a, t) => { const T = words(t), W = [...words(a.role)]; return W.length > 0 && W.filter((x) => T.has(x)).length / W.length >= 0.6; };
const day = (d) => { const x = new Date(d); if (Number.isNaN(+x)) throw new Error('Not a date: ' + d); return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

// What to search for, so that the same mail is not read over and over.
export function mailQuery() {
  const s = settings(), last = +(D.getMeta('mailAt') || 0), start = Math.max(Date.now() - 45 * 864e5, s.trackEmailsFrom ? Date.parse(s.trackEmailsFrom + 'T12:00') : 0, last ? last - 3 * 864e5 : 0);
  return { gmailSearch: `after:${day(start).replace(/-/g, '/')} (application OR applying OR applied OR assessment OR "next steps" OR "action required") -in:sent`, lastChecked: last ? new Date(last).toISOString() : null };
}
export function record(emails) {
  const since = settings().trackEmailsFrom || '', out = { marked: [], confirmed: [], unclear: [], readInFull: [], moreToDo: [], notConfirmations: [] };
  D.tx(() => {
    for (const m of [...emails].sort((a, b) => a.date.localeCompare(b.date))) {
      const on = day(m.date), A = D.listDocs('applications'); if ((since && on < since) || A.some((a) => a.mailId === m.id)) continue;
      if (NOT.test(m.subject) || !(OK.test(m.subject) || OK.test(m.text || ''))) { out.notConfirmations.push({ id: m.id, subject: m.subject }); continue; }
      const P = A.filter((a) => !a.mailId && ['Approved', 'Ready to submit', 'Applied'].includes(a.status) && (a.events?.[0]?.date || '') <= on);
      // A name found only deep in the message is weaker proof, so the role has to fit as well.
      const C = P.filter((a) => from(a, m) && (!m.full || a.status === 'Applied' || from(a, { ...m, text: '' }) || roleIn(a, m.text || ''))); if (!C.length && P.length && !m.full && !A.some((a) => a.mailId && from(a, m))) { out.readInFull.push({ id: m.id, subject: m.subject }); continue; } if (!C.length) { out.notConfirmations.push({ id: m.id, subject: m.subject }); continue; }
      const a = which(C, m.subject + ' ' + (m.text || '')); if (!a) { out.unclear.push({ id: m.id, company: C[0].company, couldBe: C.map((c) => ({ id: c.id, role: c.role })) }); continue; }
      const was = a.status === 'Applied'; D.patchDoc('applications', a.id, { mailId: m.id, events: [...(a.events || []), { date: on, text: was ? 'Confirmation email received' : 'Submitted', source: 'Gmail' }], ...(was ? {} : { status: 'Applied', appliedOn: on, nextStep: '', sent: '' }) });
      out[was ? 'confirmed' : 'marked'].push(`${a.company}: ${a.role}`);
    }
    for (const m of emails) {
      const on = day(m.date); if ((since && on < since) || LOGIN.test(m.subject) || !(ACT.test(m.subject) || ACT2.test(m.text || ''))) continue;
      const C = D.listDocs('applications').filter((a) => a.status === 'Applied' && from(a, m) && (a.events?.[0]?.date || '') <= on); if (!C.length || C.some((a) => (a.mailId === m.id && !ACT.test(m.subject)) || a.seenMail?.includes(m.id))) continue;
      const a = which(C, m.subject + ' ' + (m.text || '')); if (!a) { if (!out.unclear.some((u) => u.id === m.id)) out.unclear.push({ id: m.id, company: C[0].company, couldBe: C.map((c) => ({ id: c.id, role: c.role })) }); continue; } const subject = m.subject.slice(0, 140);
      D.patchDoc('applications', a.id, { actionMail: m.id, seenMail: [...(a.seenMail || []), m.id].slice(-40), ...(a.nextStep ? {} : { nextStep: `Check their email: “${subject}”` }), events: [...(a.events || []), { date: on, text: 'Email asking for something more: ' + subject, source: 'Gmail' }] }); out.moreToDo.push({ id: a.id, company: a.company, subject });
    }
    out.notConfirmations = out.notConfirmations.filter((x) => !emails.some((m) => m.id === x.id && D.listDocs('applications').some((a) => a.actionMail === m.id)));
    D.setMeta('mailAt', Date.now()); D.setMeta('mailAsked', ''); D.setMeta('mailUnclear', JSON.stringify([...new Set(out.unclear.map((u) => u.company))]));
  });
  out.noConfirmationYet = D.listDocs('applications').filter((a) => a.status === 'Applied' && !a.mailId && !a.mailOk).map((a) => `${a.company}: ${a.role}`); return out;
}
export const mailState = () => ({ at: +(D.getMeta('mailAt') || 0), asked: !!D.getMeta('mailAsked'), unclear: JSON.parse(D.getMeta('mailUnclear') || '[]') });
export const askMail = () => D.setMeta('mailAsked', '1');
