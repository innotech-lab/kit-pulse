import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';
import { notify } from '../../core/notify.ts';

test('effacer seulement les notifications lues de son propre compte', async () => {
  const api = await startTestApi();
  try {
    const member = await api.login('daniel'), other = await api.login('stany');
    notify(api.ctx, [4, 6], { kind: 'TASK_UPDATED', title: 'À lire' });
    notify(api.ctx, [4, 6], { kind: 'TASK_UPDATED', title: 'Lue' });
    const myList = await api.call('GET', '/notifications', { cookie: member });
    const otherList = await api.call('GET', '/notifications', { cookie: other });
    await api.call('POST', `/notifications/${myList.json.items[0].id}/read`, { cookie: member });
    await api.call('POST', `/notifications/${otherList.json.items[0].id}/read`, { cookie: other });
    assert.equal((await api.call('GET', '/notifications', { cookie: member })).json.read, 1);
    const deleted = await api.call('DELETE', '/notifications/read', { cookie: member });
    assert.deepEqual([deleted.status, deleted.json.deleted], [200, 1]);
    const mine = await api.call('GET', '/notifications', { cookie: member });
    assert.deepEqual([mine.json.read, mine.json.unread, mine.json.items.length], [0, 1, 1]);
    const theirs = await api.call('GET', '/notifications', { cookie: other });
    assert.deepEqual([theirs.json.read, theirs.json.unread, theirs.json.items.length], [1, 1, 2]);
    assert.equal((await api.call('DELETE', '/notifications/read', { cookie: member })).json.deleted, 0);
    for (let i = 0; i < 51; i++) notify(api.ctx, [4], { kind: 'TASK_UPDATED', title: `Nouvelle ${i}` });
    api.ctx.db.prepare('UPDATE notifications SET read_at = ? WHERE id = (SELECT MIN(id) FROM notifications WHERE user_id = ?)').run(api.ctx.now().toISOString(), 4);
    const limited = await api.call('GET', '/notifications', { cookie: member });
    assert.equal(limited.json.read, 1);
    assert.equal(limited.json.items.some((item: { readAt: string | null }) => item.readAt !== null), false);
    assert.equal((await api.call('DELETE', '/notifications/read', { cookie: member })).json.deleted, 1);
  } finally { await api.close(); }
});

test('notifications : ordre, limite, compteur et isolation entre comptes', async () => {
  const api = await startTestApi();
  try {
    const member = await api.login('daniel'), other = await api.login('stany');
    for (let i = 0; i < 55; i++) notify(api.ctx, [4], { kind: 'TASK_UPDATED', title: `Tâche ${i}`, link: '#tasks' });
    const list = await api.call('GET', '/notifications', { cookie: member });
    assert.equal(list.json.unread, 55); assert.equal(list.json.items.length, 50);
    const id = list.json.items[0].id;
    assert.equal((await api.call('POST', `/notifications/${id}/read`, { cookie: other })).status, 404);
    assert.equal((await api.call('POST', `/notifications/${id}/read`, { cookie: member })).status, 204);
    const next = await api.call('GET', '/notifications', { cookie: member });
    assert.equal(next.json.unread, 54); assert.equal(next.json.items.at(-1).id, id);
    assert.equal((await api.call('POST', `/notifications/${id}/read`, { cookie: member })).status, 204);
    assert.equal((await api.call('POST', '/notifications/read-all', { cookie: other })).status, 204);
    assert.equal((await api.call('GET', '/notifications', { cookie: member })).json.unread, 54);
    await api.call('POST', '/notifications/read-all', { cookie: member });
    assert.equal((await api.call('GET', '/notifications', { cookie: member })).json.unread, 0);
  } finally { await api.close(); }
});

test('notifications : attributions, modifications, justifications, refus, agenda et mot de passe', async () => {
  const api = await startTestApi();
  try {
    const admin = await api.login('admin'), rh = await api.login('rh'), member = await api.login('daniel');
    const task = await api.call('POST', '/tasks', { cookie: admin, body: { title: 'Travail', assigneeId: 4, workDate: '2026-11-25' } });
    assert.equal(task.status, 200);
    await api.call('PATCH', `/tasks/${task.json.id}`, { cookie: admin, body: { title: 'Travail modifié' } });
    const self = await api.call('POST', '/tasks', { cookie: member, body: { title: 'Ma tâche', assigneeId: 4, workDate: '2026-11-25' } });
    assert.equal(self.status, 200);
    const j = await api.call('POST', '/justifications', { cookie: member, body: { workDate: '2026-11-25', kind: 'ABSENCE', reason: 'Motif' } });
    assert.equal(j.status, 200);
    assert.equal((await api.call('POST', `/justifications/${j.json.id}/review`, { cookie: rh, body: { status: 'REJECTED', note: 'Précision requise' } })).status, 200);
    const event = await api.call('POST', '/agenda', { cookie: admin, body: { userId: 4, title: 'Réunion', kind: 'MEETING', startsAt: '2026-11-25T08:00:00.000Z', endsAt: '2026-11-25T09:00:00.000Z' } });
    assert.equal(event.status, 200);
    const punch = api.ctx.db.prepare("INSERT INTO punches (user_id, type, at, work_date, source, created_by, review_status) VALUES (4, 'IN', '2026-11-25T06:00:00.000Z', '2026-11-25', 'AGENT', 4, 'PENDING')").run();
    assert.equal((await api.call('POST', `/presence/reviews/${punch.lastInsertRowid}`, { cookie: rh, body: { status: 'REJECTED', note: 'Photo illisible' } })).status, 200);
    let list = await api.call('GET', '/notifications', { cookie: member });
    const kinds = list.json.items.map((n: { kind: string }) => n.kind);
    for (const kind of ['TASK_ASSIGNED', 'TASK_UPDATED', 'JUSTIFICATION_DECIDED', 'AGENDA_EVENT_ADDED', 'ARRIVAL_REJECTED']) assert.ok(kinds.includes(kind), kind);
    assert.equal(kinds.filter((kind: string) => kind === 'TASK_ASSIGNED').length, 1);
    assert.equal(list.json.items.find((n: { kind: string }) => n.kind === 'ARRIVAL_REJECTED').body, 'Photo illisible');
    assert.ok((await api.call('GET', '/notifications', { cookie: admin })).json.items.some((n: { kind: string }) => n.kind === 'JUSTIFICATION_SUBMITTED'));
    assert.ok((await api.call('GET', '/notifications', { cookie: rh })).json.items.some((n: { kind: string }) => n.kind === 'JUSTIFICATION_SUBMITTED'));
    assert.equal((await api.call('POST', '/users/4/reset-password', { cookie: admin, body: { password: 'Temporaire-123' } })).status, 204);
    const relog = await api.call('POST', '/auth/login', { body: { email: 'daniel@kitpulse.local', password: 'Temporaire-123' } });
    assert.equal((await api.call('POST', '/auth/change-password', { cookie: relog.cookie, body: { current: 'Temporaire-123', next: 'Nouveau-secret-123' } })).status, 200);
    list = await api.call('GET', '/notifications', { cookie: relog.cookie });
    assert.ok(list.json.items.some((n: { kind: string }) => n.kind === 'PASSWORD_RESET'));
  } finally { await api.close(); }
});

test('jeton push du téléphone : enregistrement, changement de compte, retrait limité à son propre jeton', async () => {
  const api = await startTestApi();
  try {
    const member = await api.login('daniel'), other = await api.login('stany');
    const token = 'ExponentPushToken[abcdefghij1234567890]';
    const tokens = () => api.ctx.db.prepare('SELECT token, user_id FROM push_tokens').all() as { token: string; user_id: number }[];
    assert.equal((await api.call('POST', '/notifications/push-token', { cookie: member, body: { token: 'pas-un-jeton', platform: 'android' } })).status, 400);
    assert.equal((await api.call('POST', '/notifications/push-token', { cookie: member, body: { token, platform: 'android' } })).status, 204);
    assert.deepEqual(tokens().map((t) => t.user_id), [4]);
    // Le même téléphone se reconnecte sous un autre compte : le jeton change de propriétaire.
    await api.call('POST', '/notifications/push-token', { cookie: other, body: { token, platform: 'android' } });
    assert.deepEqual(tokens().map((t) => t.user_id), [6]);
    await api.call('DELETE', '/notifications/push-token', { cookie: member, body: { token } });
    assert.equal(tokens().length, 1, 'un autre compte ne peut pas retirer ce jeton');
    await api.call('DELETE', '/notifications/push-token', { cookie: other, body: { token } });
    assert.equal(tokens().length, 0);
    assert.equal((await api.call('POST', '/notifications/push-token', { body: { token, platform: 'android' } })).status, 401);
  } finally { await api.close(); }
});
