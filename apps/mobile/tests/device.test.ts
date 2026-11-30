import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { publicSpki, signNonce } from '../src/deviceCrypto.ts';

test('la preuve mobile est vérifiable par le serveur et refuse un défi modifié', () => {
  const secret = randomBytes(32), nonce = 'device-challenge-test-123';
  const key = createPublicKey({ key: Buffer.from(publicSpki(secret)), format: 'der', type: 'spki' });
  const signature = signNonce(secret, nonce);
  assert.equal(signature.length, 64);
  assert.equal(verify('sha256', Buffer.from(nonce), { key, dsaEncoding: 'ieee-p1363' }, signature), true);
  assert.equal(verify('sha256', Buffer.from(`${nonce}-changed`), { key, dsaEncoding: 'ieee-p1363' }, signature), false);
});
