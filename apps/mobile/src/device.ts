import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import * as Device from 'expo-device';
import * as Application from 'expo-application';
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

/** Empreinte du téléphone : identifiant Android (stable même si l'app est désinstallée puis réinstallée), haché.
 *  Elle permet au serveur de repérer un téléphone qui « ressemble à celui d'un autre » si la clé a été effacée. */
async function fingerprint(): Promise<string | null> {
  try {
    const raw = Platform.OS === 'android' ? Application.getAndroidId() : Platform.OS === 'ios' ? await Application.getIosIdForVendorAsync() : null;
    if (!raw) return null;
    return await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `kitpulse-app:${raw}:${Device.modelName ?? ''}`);
  } catch { return null; }
}

export async function proveDevice(nonce: string, owner: string) {
  const key = await privateKey();
  const publicKey = fromByteArray(publicSpki(key));
  const model = Device.modelName || (Platform.OS === 'ios' ? 'iPhone' : 'Téléphone Android');
  const print = await fingerprint();
  const registration = await api<{ keyId: string; status: string; mine: boolean }>('POST', '/devices/web/register', { publicKey, label: `${model} (app) de ${owner}`.slice(0, 80), fingerprint: print });
  // Gardé pour les pointages hors ligne (on ne peut pas réenregistrer l'appareil sans réseau).
  await SecureStore.setItemAsync(KEY_ID, registration.keyId).catch(() => {});
  const signature = signNonce(key, nonce);
  return { deviceKeyId: registration.keyId, deviceSignature: fromByteArray(signature), fingerprint: print, privateMode: null };
}

const KEY_ID = 'kitpulse.device.keyid.v1';
/** Signe un pointage hors ligne avec la clé de ce téléphone. null si le téléphone n'a jamais pointé en ligne. */
export async function signOffline(payload: string): Promise<{ deviceKeyId: string; deviceSignature: string } | null> {
  const keyId = await SecureStore.getItemAsync(KEY_ID).catch(() => null);
  if (!keyId) return null;
  return { deviceKeyId: keyId, deviceSignature: fromByteArray(signNonce(await privateKey(), payload)) };
}
