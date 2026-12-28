// Gives the page the same small database and message interface it had as a claude.ai artifact, backed by this computer.
{
  const L = {}, api = async (path, body) => {
    const r = await fetch('api/' + path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'the local server did not answer'), { code: j.code }); return j;
  };
  const emit = (c, rows) => L[c]?.({ docs: rows.map(({ id, ...d }) => ({ id, data: () => d })) });
  const load = async (c) => emit(c, await api('docs/' + c));
  let seen = '';
  const poll = async () => {
    try { const v = await api('version'); comments.listening = v.listening; if (seen && v.v !== seen) for (const c in L) await load(c); if (seen && v.roles !== roles && roles !== undefined) location.reload(); seen = v.v; roles = v.roles; } catch {}
    setTimeout(poll, document.hidden ? 8000 : 2000);
  };
  let roles;
  const write = (op, p) => async (data) => { const [c, ...id] = p.split('/'); await api('write', { op, col: c, id: id.join('/'), data }); await load(c); };
  const db = { collection: (c) => ({ onSnapshot(ok, bad) { L[c] = ok; load(c).catch(bad); } }), doc: (p) => ({ set: write('set', p), update: write('update', p), delete: write('delete', p) }) };
  const comments = { listening: false, canSendToClaude: async () => { await api('version'); return 'available'; }, anchorFor: async () => null, sendToClaude: ({ ids }) => api('request', { ids }) };
  window.claude = { use: async (n) => ({ db, comments })[n] };
  poll();
}
