import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';

test('Taches dans l agenda : creneau, sans echeance jusqu a la fin, droits de lecture', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const daniel = await api.login('daniel'), stany = await api.login('stany'), rh = await api.login('rh');
  const mk = (body: Record<string, unknown>) => api.call('POST', '/tasks', { cookie: daniel, body: { assigneeId: 4, ...body } });
  // Creneau incomplet ou inverse : refuse.
  assert.equal((await mk({ title: 'x', workDate: '2026-11-25', startTime: '10:00', endTime: null })).status, 400);
  assert.equal((await mk({ title: 'x', workDate: '2026-11-25', startTime: '11:00', endTime: '10:00' })).status, 400);
  const slot = await mk({ title: 'Atelier client', workDate: '2026-11-25', startTime: '10:00', endTime: '11:30' });
  assert.deepEqual([slot.status, slot.json.startTime, slot.json.endTime], [200, '10:00', '11:30']);
  const open = await mk({ title: 'Veille technologique', workDate: '2026-11-23' }); // sans echeance
  const week = (await api.call('GET', '/agenda/tasks?from=2026-11-23&to=2026-11-27', { cookie: daniel })).json as { id: number; until: string; openEnded: boolean }[];
  const o = week.find((x) => x.id === open.json.id)!;
  assert.deepEqual([o.openEnded, o.until], [true, '2026-11-27']);
  assert.ok(week.some((x) => x.id === slot.json.id));
  // Terminee le 25 : affichee jusqu'au 25 seulement.
  await api.call('POST', `/tasks/${open.json.id}/progress`, { cookie: daniel, body: { progress: 100, status: 'DONE', note: 'Synthese partagee' } });
  const after = (await api.call('GET', '/agenda/tasks?from=2026-11-23&to=2026-11-27', { cookie: daniel })).json.find((x: { id: number }) => x.id === open.json.id);
  assert.deepEqual([after.until, after.openEnded], ['2026-11-25', false]);
  // Un membre ne lit pas l'agenda d'un autre ; la RH oui.
  assert.equal((await api.call('GET', '/agenda/tasks?from=2026-11-23&to=2026-11-27&userId=4', { cookie: stany })).status, 403);
  const seen = (await api.call('GET', '/agenda/tasks?from=2026-11-23&to=2026-11-27&userId=4', { cookie: rh })).json.map((x: { id: number }) => x.id);
  assert.ok(seen.includes(slot.json.id) && seen.includes(open.json.id));
});

test('Recap d activite : terminees, ouvertes, notes, agenda ; reserve a soi, aux RH et a l admin', async (t) => {
  const api = await startTestApi(); t.after(() => api.close());
  const daniel = await api.login('daniel'), stany = await api.login('stany'), rh = await api.login('rh');
  const a = (await api.call('POST', '/tasks', { cookie: daniel, body: { assigneeId: 4, title: 'Rapport mensuel', workDate: '2026-11-24', dueDate: '2026-11-25' } })).json;
  const b = (await api.call('POST', '/tasks', { cookie: daniel, body: { assigneeId: 4, title: 'Refonte du site', workDate: '2026-11-24' } })).json;
  await api.call('POST', `/tasks/${a.id}/progress`, { cookie: daniel, body: { progress: 100, status: 'DONE', note: 'Envoye a la direction' } });
  await api.call('POST', `/tasks/${b.id}/progress`, { cookie: daniel, body: { progress: 40, status: 'DOING', note: 'Maquettes validees' } });
  await api.call('POST', '/agenda', { cookie: daniel, body: { title: 'Point equipe', kind: 'MEETING', startsAt: '2026-11-25T08:00:00.000Z', endsAt: '2026-11-25T09:00:00.000Z' } });
  const r = (await api.call('GET', '/reports/activity?from=2026-11-23&to=2026-11-29', { cookie: daniel })).json;
  assert.ok(r.done.some((x: { title: string }) => x.title === 'Rapport mensuel')); // la base de test contient aussi des taches de demo
  assert.ok(r.open.some((x: { title: string; progress: number }) => x.title === 'Refonte du site' && x.progress === 40));
  assert.deepEqual(r.notes.map((n: { note: string }) => n.note), ['Envoye a la direction', 'Maquettes validees']);
  assert.equal(r.events.length >= 1, true);
  assert.equal(typeof r.attendance.presentDays, 'number');
  assert.equal((await api.call('GET', '/reports/activity?from=2026-11-23&to=2026-11-29&userId=4', { cookie: stany })).status, 403);
  assert.equal((await api.call('GET', '/reports/activity?from=2026-11-23&to=2026-11-29&userId=4', { cookie: rh })).json.person.fullName, 'Daniel');
  assert.equal((await api.call('GET', '/reports/activity?from=2026-01-01&to=2026-11-29', { cookie: daniel })).status, 400);
});
