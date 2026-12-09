import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';
import { remindMissingOut } from './missingOut.ts';

test('Depart oublie : rappel perso apres la fin de journee, RH et admin prevenus seulement a 21:00', async (t) => {
  const api = await startTestApi({});
  t.after(() => api.close());
  const ctx = api.ctx;
  const daniel = (ctx.db.prepare("SELECT id FROM users WHERE email LIKE 'daniel%'").get() as { id: number }).id;
  let now = new Date('2026-11-25T14:30:00Z'); // 16:30 a Bujumbura (UTC+2)
  ctx.now = () => now;
  ctx.db.prepare("INSERT INTO punches (user_id, type, at, work_date, source, reason, created_by, review_status) VALUES (?, 'IN', '2026-11-25T06:00:00Z', '2026-11-25', 'MANUAL', 'test', ?, 'APPROVED')").run(daniel, daniel);
  const notes = () => ctx.db.prepare("SELECT u.role, n.user_id FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.kind = 'MISSING_OUT'").all() as { role: string; user_id: number }[];
  assert.equal(remindMissingOut(ctx), 0);
  now = new Date('2026-11-25T15:31:00Z'); // 17:31 : rappel a Daniel seul
  assert.equal(remindMissingOut(ctx), 1);
  assert.equal(remindMissingOut(ctx), 0);
  assert.deepEqual(notes().map((n) => n.user_id), [daniel]);
  now = new Date('2026-11-25T19:01:00Z'); // 21:01 : RH et admin prevenus, une fois
  assert.equal(remindMissingOut(ctx), 1);
  assert.equal(remindMissingOut(ctx), 0);
  const roles = notes().map((n) => n.role);
  assert.ok(roles.includes('HR') && roles.includes('ADMIN'));
});

test('Apres 21:00 la journee est terminee : un depart oublie ne laisse personne present', async (t) => {
  const api = await startTestApi({});
  t.after(() => api.close());
  const ctx = api.ctx;
  const daniel = (ctx.db.prepare("SELECT id FROM users WHERE email LIKE 'daniel%'").get() as { id: number }).id;
  let now = new Date('2026-11-25T18:59:00Z'); // 20:59 a Bujumbura
  ctx.now = () => now;
  ctx.db.prepare("INSERT INTO punches (user_id, type, at, work_date, source, reason, created_by, review_status) VALUES (?, 'IN', '2026-11-25T06:00:00Z', '2026-11-25', 'MANUAL', 'test', ?, 'APPROVED')").run(daniel, daniel);
  const rh = await api.login('rh');
  const present = async () => ((await api.call('GET', '/presence/today', { cookie: rh })).json as { userId: number; present: boolean }[]).find((p) => p.userId === daniel)!.present;
  assert.equal(await present(), true, 'encore present avant 21:00');
  now = new Date('2026-11-25T19:00:00Z'); // 21:00
  assert.equal(await present(), false, 'journee terminee a 21:00');
  now = new Date('2026-11-25T20:41:00Z'); // 22:41
  assert.equal(await present(), false);
});

test('Depart oublie : la RH ajoute le depart a la main (apres l arrivee, une seule fois), la personne est prevenue', async (t) => {
  const api = await startTestApi({});
  t.after(() => api.close());
  const ctx = api.ctx;
  ctx.now = () => new Date('2026-11-26T08:00:00Z');
  const daniel = (ctx.db.prepare("SELECT id FROM users WHERE email LIKE 'daniel%'").get() as { id: number }).id;
  ctx.db.prepare("INSERT INTO punches (user_id, type, at, work_date, source, reason, created_by, review_status) VALUES (?, 'IN', '2026-11-25T06:00:00Z', '2026-11-25', 'MANUAL', 'test', ?, 'APPROVED')").run(daniel, daniel);
  const hr = await api.login('admin'), member = await api.login('stany');
  const add = (at: string, cookie = hr) => api.call('POST', '/presence/manual', { cookie, body: { userId: daniel, type: 'OUT', at, reason: 'Oubli signale par la personne' } });
  assert.equal((await add('2026-11-25T15:00:00Z', member)).status, 403);
  assert.equal((await add('2026-11-25T05:00:00Z')).json.error.code, 'OUT_BEFORE_IN');
  assert.equal((await add('2026-11-22T15:00:00Z')).json.error.code, 'WRONG_ORDER');
  assert.equal((await add('2026-11-25T15:00:00Z')).status, 201);
  assert.equal((await add('2026-11-25T15:30:00Z')).json.error.code, 'DUPLICATE');
  const days = await api.call('GET', `/attendance?from=2026-11-25&to=2026-11-25`, { cookie: hr });
  const day = days.json.find((d: { userId: number }) => d.userId === daniel);
  assert.deepEqual([day.missingOut, day.lastOut], [false, '2026-11-25T15:00:00Z']);
  const note = ctx.db.prepare("SELECT title, body FROM notifications WHERE user_id = ? AND title = 'Départ ajouté par la RH'").get(daniel) as { body: string };
  assert.match(note.body, /17:00/);
});
