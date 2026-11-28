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
