import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestApi } from '../../testing.ts';
import { remindMissingOut } from './missingOut.ts';

test('Depart oublie : rappel a la personne, a la RH et a l admin, une seule fois', async (t) => {
  const api = await startTestApi({});
  t.after(() => api.close());
  const ctx = api.ctx;
  const daniel = (ctx.db.prepare("SELECT id FROM users WHERE email LIKE 'daniel%'").get() as { id: number }).id;
  let now = new Date('2026-11-25T14:30:00Z'); // 16:30 a Bujumbura (UTC+2), avant 17:30
  ctx.now = () => now;
  ctx.db.prepare("INSERT INTO punches (user_id, type, at, work_date, source, reason, created_by, review_status) VALUES (?, 'IN', '2026-11-25T06:00:00Z', '2026-11-25', 'MANUAL', 'test', ?, 'APPROVED')").run(daniel, daniel);
  assert.equal(remindMissingOut(ctx), 0);
  now = new Date('2026-11-25T15:31:00Z'); // 17:31
  assert.equal(remindMissingOut(ctx), 1);
  assert.equal(remindMissingOut(ctx), 0);
  const roles = (ctx.db.prepare("SELECT u.role FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.kind = 'MISSING_OUT'").all() as { role: string }[]).map((r) => r.role);
  assert.ok(roles.includes('HR') && roles.includes('ADMIN') && roles.length >= 3);
});
