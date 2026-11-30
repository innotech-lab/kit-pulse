import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';

test('AGD-001..003 : evenement personnel, droits et validation', async () => {
  const api = await startTestApi();
  try {
    const member = await api.login('stany'), other = await api.login('daniel'), admin = await api.login('admin');
    const body = { title: 'Reunion', kind: 'MEETING', startsAt: '2026-11-25T10:00:00.000Z', endsAt: '2026-11-25T11:00:00.000Z' };
    assert.equal((await api.call('POST', '/agenda', { cookie: member, body: { ...body, userId: 4 } })).status, 403);
    assert.equal((await api.call('POST', '/agenda', { cookie: member, body: { ...body, endsAt: body.startsAt } })).status, 400);
    const created = await api.call('POST', '/agenda', { cookie: member, body });
    assert.equal(created.status, 200);
    const id = created.json.id;
    assert.equal((await api.call('GET', '/agenda?from=2026-11-25&to=2026-11-25', { cookie: member })).status, 403);
    assert.ok((await api.call('GET', '/agenda/me?from=2026-11-25&to=2026-11-25', { cookie: member })).json.some((e: { id: number }) => e.id === id));
    assert.ok((await api.call('GET', '/agenda?from=2026-11-25&to=2026-11-25&userId=6', { cookie: admin })).json.some((e: { id: number }) => e.id === id));
    assert.equal((await api.call('PATCH', `/agenda/${id}`, { cookie: other, body: { title: 'Interdit' } })).status, 403);
    assert.equal((await api.call('PATCH', `/agenda/${id}`, { cookie: member, body: { title: 'Modifie' } })).json.title, 'Modifie');
    assert.equal((await api.call('DELETE', `/agenda/${id}`, { cookie: other })).status, 403);
    assert.equal((await api.call('DELETE', `/agenda/${id}`, { cookie: member })).status, 204);
    assert.equal((await api.call('DELETE', `/agenda/${id}`, { cookie: member })).status, 404);
  } finally { await api.close(); }
});

test('Notifications : on voit qui a attribue la tache ou ajoute l evenement', async () => {
  const api = await startTestApi();
  try {
    const rh = await api.login('rh'), daniel = await api.login('daniel');
    const author = (await api.call('GET', '/auth/me', { cookie: rh })).json.fullName as string;
    await api.call('POST', '/agenda', { cookie: rh, body: { title: 'Point RH', kind: 'MEETING', startsAt: '2026-12-02T08:00:00.000Z', endsAt: '2026-12-02T09:00:00.000Z', userId: 4 } });
    await api.call('POST', '/tasks', { cookie: rh, body: { title: 'Rapport mensuel', assigneeId: 4, workDate: '2026-12-01', dueDate: '2026-12-04' } });
    const items = (await api.call('GET', '/notifications', { cookie: daniel })).json.items as { kind: string; title: string; body: string }[];
    const event = items.find((n) => n.kind === 'AGENDA_EVENT_ADDED')!, task = items.find((n) => n.kind === 'TASK_ASSIGNED')!;
    assert.equal(event.title, `${author} a ajouté un événement à votre agenda`);
    assert.match(event.body, /^Point RH · .*2 déc.* · 10:00–11:00$/); // 08:00 UTC = 10:00 à Bujumbura
    assert.equal(task.title, `${author} vous a attribué une tâche`);
    assert.match(task.body, /^Rapport mensuel · échéance 4 déc/);
  } finally { await api.close(); }
});
