// Journal des erreurs. L'appareil signale ici les échecs réseau (le serveur ne les a jamais vus) dès que la connexion revient ;
// l'admin retrouve une erreur par la référence que la personne lui donne.
import { z } from 'zod';
import type { Ctx } from '../../core/context.ts';
import { logError } from '../../core/errorLog.ts';
import { createModule, parse } from '../../core/module.ts';
import { currentUser } from '../../core/session.ts';

const Report = z.object({ reports: z.array(z.object({
  ref: z.string().min(1).max(20), at: z.string().max(40), code: z.string().max(60), status: z.number().int(),
  method: z.string().max(10).optional(), path: z.string().max(200).optional(), message: z.string().max(500).optional(),
})).max(20) });

export default function errorsModule(ctx: Ctx) {
  const { router, route } = createModule(ctx, 'errors');
  route('post', '/client', ({ body, req }) => {
    const { reports } = parse(Report, body);
    const mobile = req.get('x-kitpulse-client') === 'mobile';
    const userId = currentUser(ctx, req)?.id ?? null;
    for (const r of reports) {
      const at = Number.isNaN(Date.parse(r.at)) ? undefined : new Date(r.at).toISOString();
      logError(ctx, { ref: r.ref, at, source: mobile ? 'app' : 'web', userId, method: r.method, path: r.path, status: r.status, code: r.code, message: r.message, detail: `reçu à ${ctx.now().toISOString()}`, client: req.get('user-agent') ?? null, ip: req.ip ?? null });
    }
  });
  route('get', '/', ({ query }) => {
    const { ref, limit } = parse(z.object({ ref: z.string().max(20).optional(), limit: z.coerce.number().int().min(1).max(500).default(100) }), query);
    const sql = `SELECT e.*, u.full_name AS user_name FROM error_log e LEFT JOIN users u ON u.id = e.user_id ${ref ? 'WHERE e.ref = ?' : ''} ORDER BY e.id DESC LIMIT ?`;
    return ctx.db.prepare(sql).all(...(ref ? [ref.toUpperCase(), limit] : [limit]));
  });
  return router;
}
