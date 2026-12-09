import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeError, rememberError } from './errorGuide.ts';

test('connexion : mot de passe incorrect, trop de tentatives, réseau', () => {
  const bad = describeError({ code: 'BAD_CREDENTIALS', status: 401, message: 'Email ou mot de passe incorrect.' });
  assert.equal(bad.kind, 'login'); assert.equal(bad.title, 'E-mail ou mot de passe incorrect'); assert.match(bad.hint!, /administration/);
  assert.equal(describeError({ code: 'TOO_MANY_ATTEMPTS', status: 429, message: 'x' }).title, 'Trop de tentatives');
  assert.equal(describeError({ code: 'OFFLINE', status: 0, message: 'Serveur injoignable.' }).title, 'Pas de connexion');
});

test('la page n’affiche qu’un texte : la fenêtre retrouve le code grâce à la mémoire des erreurs', () => {
  rememberError({ code: 'OUT_OF_SITE', status: 403, message: 'Vous n’êtes pas au KiT Hub (à 2,0 km).' });
  const v = describeError('Vous n’êtes pas au KiT Hub (à 2,0 km).');
  assert.deepEqual([v.kind, v.title, v.message], ['place', 'Vous n’êtes pas au KiT Hub', 'Vous n’êtes pas au KiT Hub (à 2,0 km).']);
});

test('données invalides : les champs sont nommés en français, pas en anglais technique', () => {
  const v = describeError({ code: 'INVALID_INPUT', status: 400, message: 'Donnees invalides.', details: [{ path: 'reason', message: 'Too small' }, { path: 'workDate', message: 'Invalid' }] });
  assert.equal(v.message, 'À compléter ou à corriger : le motif, la date.');
});

test('erreurs inconnues : serveur, droits, conflit, ou message local de la page', () => {
  assert.equal(describeError({ code: 'X', status: 500, message: 'boom' }).kind, 'server');
  assert.equal(describeError({ code: 'X', status: 403, message: 'Non.' }).kind, 'rights');
  assert.equal(describeError('Autorisez la caméra.').message, 'Autorisez la caméra.');
});

test('compte desactive : fenetre dediee, pas « e-mail ou mot de passe incorrect »', () => {
  const v = describeError({ code: 'ACCOUNT_DISABLED', status: 403, message: 'Ce compte a été désactivé.' });
  assert.equal(v.title, 'Compte désactivé');
  assert.match(v.hint ?? '', /RH ou l’administration/);
  assert.equal(describeError({ code: 'ACCOUNT_DISABLED', status: 403, message: 'x', ref: 'ABC234', method: 'POST', path: '/auth/login' }).reference, null);
  assert.match(describeError({ code: 'INTERNAL', status: 500, message: 'x', ref: 'ABC234' }).reference ?? '', /Réf. ABC234/);
});
