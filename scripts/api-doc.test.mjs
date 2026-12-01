// La référence d'API (docs/API.md) doit toujours correspondre à la table des routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderApiDoc } from './api-doc.ts';

test('docs/API.md est à jour avec packages/contracts/src/routes.ts', () => {
  const actual = readFileSync(resolve(import.meta.dirname, '../docs/API.md'), 'utf8');
  assert.equal(actual, renderApiDoc(), 'Lancez : node scripts/api-doc.ts');
});
