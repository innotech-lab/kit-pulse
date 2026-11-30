import { p256 } from '@noble/curves/p256';
import { sha256 } from '@noble/hashes/sha256';

// SubjectPublicKeyInfo P-256, suivi de la clé publique non compressée de 65 octets.
const SPKI_PREFIX = Uint8Array.from([0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00]);
export function publicSpki(key: Uint8Array) {
  const raw = p256.getPublicKey(key, false), result = new Uint8Array(SPKI_PREFIX.length + raw.length);
  result.set(SPKI_PREFIX); result.set(raw, SPKI_PREFIX.length); return result;
}
export function signNonce(key: Uint8Array, nonce: string) {
  const bytes = Uint8Array.from(nonce, (ch) => ch.charCodeAt(0));
  return p256.sign(sha256(bytes), key).toCompactRawBytes();
}
