import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as Device from 'expo-device';
import { p256 } from '@noble/curves/p256';
import { fromByteArray, toByteArray } from 'base64-js';
import { Platform } from 'react-native';
import { api } from './api';
import { publicSpki, signNonce } from './deviceCrypto';

const KEY = 'kitpulse.device.p256.v1';
let inFlight: Promise<Uint8Array> | null = null;
async function privateKey() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const stored = await SecureStore.getItemAsync(KEY);
    if (stored) { const bytes = toByteArray(stored); if (p256.utils.isValidPrivateKey(bytes)) return bytes; throw new Error('Clé d’appareil illisible.'); }
    let key = Crypto.getRandomBytes(32);
    while (!p256.utils.isValidPrivateKey(key)) key = Crypto.getRandomBytes(32);
    await SecureStore.setItemAsync(KEY, fromByteArray(key));
    return key;
  })();
  try { return await inFlight; } finally { inFlight = null; }
}

export async function proveDevice(nonce: string, owner: string) {
  const key = await privateKey();
  const publicKey = fromByteArray(publicSpki(key));
  const model = Device.modelName || (Platform.OS === 'ios' ? 'iPhone' : 'Téléphone Android');
  const registration = await api<{ keyId: string; status: string; mine: boolean }>('POST', '/devices/web/register', { publicKey, label: `${model} de ${owner}`.slice(0, 80), fingerprint: null });
  const signature = signNonce(key, nonce);
  return { deviceKeyId: registration.keyId, deviceSignature: fromByteArray(signature), fingerprint: null, privateMode: null };
}
