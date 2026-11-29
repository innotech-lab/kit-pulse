import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';

const LETTER = 'Madame, Monsieur, je sollicite un congé pour raisons familiales. Je reste joignable si besoin.';

test('Conge : lettre, decision RH avec dates accordees, notification, jours en conge (ni absence ni retard)', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const daniel = await api.login('daniel'), rh = await api.login('rh'), admin = await api.login('admin');
  // Lettre trop courte, dates inversees : refusees.
  assert.equal((await api.call('POST', '/leaves', { cookie: daniel, body: { kind: 'FAMILY', startDate: '2026-11-26', endDate: '2026-11-27', subject: 'Congé', letter: 'Trop court' } })).status, 400);
  assert.equal((await api.call('POST', '/leaves', { cookie: daniel, body: { kind: 'FAMILY', startDate: '2026-11-27', endDate: '2026-11-26', subject: 'Congé', letter: LETTER } })).status, 400);
  // Demande du jeudi 26 au lundi 30 : RH et admin notifies.
  const a = await api.call('POST', '/leaves', { cookie: daniel, body: { kind: 'FAMILY', startDate: '2026-11-26', endDate: '2026-11-30', subject: 'Mariage de ma soeur', letter: LETTER } });
  assert.deepEqual([a.status, a.json.status, a.json.workDays], [201, 'PENDING', 3]);
  for (const c of [rh, admin]) assert.ok((await api.call('GET', '/notifications', { cookie: c })).json.items.some((n: { kind: string }) => n.kind === 'LEAVE_REQUESTED'));
  // Chevauchement refuse ; la gestion est reservee aux RH et a l'administration.
  assert.equal((await api.call('POST', '/leaves', { cookie: daniel, body: { kind: 'ANNUAL', startDate: '2026-11-27', endDate: '2026-11-27', subject: 'Autre', letter: LETTER } })).status, 409);
  assert.equal((await api.call('GET', '/leaves', { cookie: daniel })).status, 403);
  assert.equal((await api.call('POST', `/leaves/${a.json.id}/decision`, { cookie: daniel, body: { status: 'APPROVED', grantedStart: '2026-11-26', grantedEnd: '2026-11-27' } })).status, 403);
  // Refus sans motif : refuse. Accord sur des dates raccourcies (26-27).
  assert.equal((await api.call('POST', `/leaves/${a.json.id}/decision`, { cookie: rh, body: { status: 'REJECTED', note: '' } })).status, 400);
  const ok = await api.call('POST', `/leaves/${a.json.id}/decision`, { cookie: rh, body: { status: 'APPROVED', grantedStart: '2026-11-26', grantedEnd: '2026-11-27', note: 'Bon mariage' } });
  assert.deepEqual([ok.json.status, ok.json.grantedEnd, ok.json.workDays, ok.json.reviewedBy], ['APPROVED', '2026-11-27', 2, 'RH Demo']);
  assert.equal((await api.call('POST', `/leaves/${a.json.id}/decision`, { cookie: admin, body: { status: 'REJECTED', note: 'non' } })).status, 409);
  const note = (await api.call('GET', '/notifications', { cookie: daniel })).json.items.find((n: { kind: string }) => n.kind === 'LEAVE_DECIDED');
  assert.equal(note.title, 'Congé accordé');
  assert.match(note.body, /dates modifiées/);
  // Le moment venu : en conge les 26 et 27, absent le 30 (hors conge accorde), bilan coherent.
  api.setClock('2026-12-01T10:00:00.000Z');
  const later = await api.login('daniel'); // la session de 12 h a expire
  const days = (await api.call('GET', '/attendance/me?from=2026-11-26&to=2026-11-30', { cookie: later })).json as { workDate: string; status: string }[];
  assert.deepEqual(days.map((d) => d.status), ['LEAVE', 'LEAVE', 'OFF', 'OFF', 'ABSENT']);
  const report = (await api.call('GET', '/reports/me?from=2026-11-26&to=2026-11-30', { cookie: later })).json;
  assert.deepEqual([report.leaveDays, report.absentUnjustified, report.expectedDays], [2, 1, 1]);
});

test('Conge : on ne decide jamais du sien ; retrait d une demande ; retour anticipe', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const daniel = await api.login('daniel'), rh = await api.login('rh'), admin = await api.login('admin');
  const own = await api.call('POST', '/leaves', { cookie: rh, body: { kind: 'ANNUAL', startDate: '2026-12-01', endDate: '2026-12-04', subject: 'Congé annuel', letter: LETTER } });
  assert.equal((await api.call('POST', `/leaves/${own.json.id}/decision`, { cookie: rh, body: { status: 'APPROVED', grantedStart: '2026-12-01', grantedEnd: '2026-12-04' } })).status, 403);
  // Retrait par la personne tant que c'est en attente.
  const w = await api.call('POST', '/leaves', { cookie: daniel, body: { kind: 'SICK', startDate: '2026-11-26', endDate: '2026-11-26', subject: 'Rendez-vous médical', letter: LETTER } });
  assert.equal((await api.call('POST', `/leaves/${w.json.id}/withdraw`, { cookie: daniel })).json.status, 'CANCELLED');
  // Conge accorde du 1er au 4 decembre, retour anticipe le 3 : il s'arrete le 2.
  const l = await api.call('POST', '/leaves', { cookie: daniel, body: { kind: 'ANNUAL', startDate: '2026-12-01', endDate: '2026-12-04', subject: 'Vacances', letter: LETTER } });
  await api.call('POST', `/leaves/${l.json.id}/decision`, { cookie: admin, body: { status: 'APPROVED', grantedStart: '2026-12-01', grantedEnd: '2026-12-04' } });
  assert.equal((await api.call('POST', `/leaves/${l.json.id}/withdraw`, { cookie: daniel })).status, 409);
  api.setClock('2026-12-03T08:00:00.000Z');
  const rh2 = await api.login('rh'), daniel2 = await api.login('daniel');
  const c = await api.call('POST', `/leaves/${l.json.id}/cancel`, { cookie: rh2, body: { note: 'Retour anticipé' } });
  assert.deepEqual([c.json.status, c.json.grantedEnd], ['APPROVED', '2026-12-02']);
  assert.ok((await api.call('GET', '/notifications', { cookie: daniel2 })).json.items.some((n: { kind: string }) => n.kind === 'LEAVE_CANCELLED'));
});
