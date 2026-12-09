// GELE : Daniel. Les modules sont decouverts automatiquement : personne n'edite ce fichier
// pour ajouter une route, donc aucun conflit de fusion ici.
import { renewMobileSession } from './core/session.ts';
import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../../../db/lib.ts';
import type { Ctx } from './core/context.ts';
import { HttpError } from './core/errors.ts';
import { logError, newRef } from './core/errorLog.ts';
import { currentUser } from './core/session.ts';

export async function createApp(ctx: Ctx) {
  const app = express();
  // Derriere nginx : l'IP reelle du poste vient de X-Forwarded-For (journal, limite d'essais de connexion).
  if (ctx.config.trustProxy) app.set('trust proxy', ctx.config.trustProxy);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:" });
    next();
  });
  // Le pointage d'arrivee transporte une photo (JPEG < 300 Ko) : limite plus large pour cette seule route.
  // Pointage avec photo (arrivée, contrôle du visage, hors ligne) : photo + images du « vivant ». Rester sous le 1 Mo de nginx.
  for (const route of ['/api/presence/punch', '/api/presence/web-punch', '/api/presence/face-check', '/api/presence/offline-punch']) app.use(route, express.json({ limit: '950kb' }));
  app.use('/api/users', express.json({ limit: '2mb' }));
  app.use('/api', express.json({ limit: '100kb' }));
  // Heure du serveur dans chaque reponse : le web et l'app l'affichent a la place de l'horloge de l'appareil.
  app.use('/api', (_req, res, next) => { res.set('X-Server-Time', String(ctx.now().getTime())); next(); });
  // Référence de la requête : affichée dans la fenêtre d'erreur, retrouvée dans error_log.
  app.use('/api', (_req, res, next) => { res.locals.ref = newRef(); res.set('X-Request-Ref', res.locals.ref); next(); });
  // App mobile : session prolongée à chaque utilisation (plus de reconnexion après 12 h).
  app.use('/api', (req, res, next) => { renewMobileSession(ctx, req, res); next(); });
  // Protection CSRF : cookie SameSite=Strict + en-tete impossible a poser depuis un formulaire tiers.
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) && req.get('x-kitpulse') !== '1') throw new HttpError(403, 'CSRF', 'En-tete X-KitPulse manquant.');
    next();
  });
  app.get('/api/health', (_req, res) => { res.json({ ok: true }); });
  const dir = resolve(import.meta.dirname, 'modules');
  for (const name of readdirSync(dir).sort()) {
    const file = resolve(dir, name, 'index.ts');
    if (!existsSync(file)) continue;
    const mod = await import(pathToFileURL(file).href);
    app.use(`/api/${name}`, mod.default(ctx));
  }
  app.use('/api', () => { throw new HttpError(404, 'NOT_FOUND', 'Route inconnue.'); });
  const dist = resolve(ROOT, 'apps/web/dist');
  if (existsSync(dist)) app.use(express.static(dist));
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const ref: string = res.locals.ref ?? newRef();
    let status: number, body: { code: string; message: string; details?: unknown };
    if (err instanceof HttpError) { status = err.status; body = { code: err.code, message: err.message, details: err.details }; }
    else {
      const s = (err as { status?: number }).status;
      if (s && s < 500) { status = s; body = { code: s === 413 ? 'TOO_LARGE' : 'BAD_REQUEST', message: s === 413 ? 'Envoi trop volumineux.' : 'Requete invalide.' }; }
      else { console.error(`[${ref}]`, err); status = 500; body = { code: 'INTERNAL', message: 'Erreur interne.' }; }
    }
    // Une session simplement expirée n'est pas une panne : pas de bruit dans le journal.
    if (!(status === 401 && req.method === 'GET')) {
      let userId: number | null = null; try { userId = currentUser(ctx, req)?.id ?? null; } catch { /* session illisible */ }
      const detail = status >= 500 && err instanceof Error ? err.stack ?? err.message : body.details === undefined ? null : JSON.stringify(body.details);
      logError(ctx, { ref, source: 'server', userId, method: req.method, path: req.originalUrl.split('?')[0], status, code: body.code, message: body.message, detail, client: req.get('x-kitpulse-client') === 'mobile' ? `app ${req.get('user-agent') ?? ''}` : req.get('user-agent') ?? null, ip: req.ip ?? null });
    }
    res.status(status).json({ error: { ...body, ref } });
  });
  return app;
}
