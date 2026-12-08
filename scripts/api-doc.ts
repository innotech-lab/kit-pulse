// Génère docs/API.md depuis la table des routes (packages/contracts/src/routes.ts), seule source de vérité.
// Usage : node scripts/api-doc.ts          (écrit docs/API.md)
//         node scripts/api-doc.ts --check  (échoue si docs/API.md n'est plus à jour ; lancé par npm test)
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROUTES } from '../packages/contracts/src/routes.ts';

const roleLabel = (roles: (typeof ROUTES)[number]['roles']) =>
  roles === 'PUBLIC' ? 'Sans compte' : roles === 'ALL' ? 'Tout compte' : roles.join(', ');

export function renderApiDoc(): string {
  const modules = [...new Set(ROUTES.map((r) => r.module))];
  const lines = [
    '# Référence de l’API',
    '',
    '> Fichier généré par `node scripts/api-doc.ts` depuis `packages/contracts/src/routes.ts`. Ne pas le modifier à la main :',
    '> modifiez la table des routes puis relancez le script. `npm test` échoue si ce fichier n’est plus à jour.',
    '',
    '## Conventions',
    '',
    '- Toutes les routes sont préfixées par `/api/<module>`.',
    '- Authentification : cookie de session `httpOnly` posé par `POST /api/auth/login`. L’app mobile utilise le même cookie.',
    '- Toute écriture (POST, PUT, PATCH, DELETE) exige l’en-tête `X-KitPulse: 1` (protection CSRF).',
    '- Réponse d’erreur : `{ "error": { "code", "message", "details", "ref" } }` ; `ref` (aussi dans l’en-tête `X-Request-Ref`) est affichée dans la fenêtre d’erreur et retrouvée dans la table `error_log` (`GET /api/errors?ref=…`). Codes HTTP : 400 données invalides, 401 non connecté, 403 droits insuffisants ou mot de passe à changer (`MUST_CHANGE_PASSWORD`), 404, 409 conflit.',
    '- Périodes : `?from=AAAA-MM-JJ&to=AAAA-MM-JJ`. Dates-heures en UTC (`…Z`) ; `workDate` est le jour local (Africa/Bujumbura).',
    '- Les corps de requête et de réponse sont décrits par les schémas Zod de `packages/contracts/src/` (`schemas.ts`, `v2.ts`, `leaves.ts`, `activity.ts`, `faceConsent.ts`).',
    '- Santé du service : `GET /api/health` → `{ "ok": true }` (sans compte).',
    '',
    `## Routes (${ROUTES.length})`,
    '',
  ];
  for (const m of modules) {
    lines.push(`### ${m}`, '', '| Méthode | Route | Accès | Ticket | Description |', '|---|---|---|---|---|');
    for (const r of ROUTES.filter((x) => x.module === m)) {
      const path = `/api/${m}${r.path === '/' ? '' : r.path}`;
      lines.push(`| ${r.method.toUpperCase()} | \`${path}\` | ${roleLabel(r.roles)} | ${r.ticket} | ${r.summary.replace(/\|/g, '\\|')} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

const target = resolve(import.meta.dirname, '../docs/API.md');
if (import.meta.main) {
  const doc = renderApiDoc();
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== doc) { console.error('docs/API.md n’est plus à jour : lancez node scripts/api-doc.ts'); process.exit(1); }
    console.log('docs/API.md à jour.');
  } else { writeFileSync(target, doc); console.log(`docs/API.md : ${ROUTES.length} routes.`); }
}
