// Pointage hors ligne : sans réseau, le pointage est gardé sur le téléphone (heure GPS, position, photos, signature
// de l'appareil) puis envoyé tout seul au retour de la connexion : à l'ouverture de l'app, au retour dans l'app et
// toutes les minutes tant qu'elle est ouverte. Le serveur le vérifie et les RH le valident.
import { AppState } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as Location from 'expo-location';
import { offlinePunchPayload, OfflinePunchInput, type PunchType } from '@kit-pulse/contracts';
import { api, ApiError } from './api';
import { signOffline } from './device';

export type PendingPunch = OfflinePunchInput & { savedAt: string };
export type RefusedPunch = { type: PunchType; at: string; message: string };
type State = { pending: PendingPunch[]; refused: RefusedPunch[] };

const FILE = `${FileSystem.documentDirectory ?? ''}offline-punches.json`;
let state: State = { pending: [], refused: [] }, loaded = false, flushing = false;
const listeners = new Set<(s: State) => void>();
const emit = () => listeners.forEach((l) => l(state));

async function load() {
  if (loaded) return;
  try { const raw = await FileSystem.readAsStringAsync(FILE); const v = JSON.parse(raw) as State; state = { pending: v.pending ?? [], refused: v.refused ?? [] }; }
  catch { /* pas encore de fichier */ }
  loaded = true;
}
async function save() { try { await FileSystem.writeAsStringAsync(FILE, JSON.stringify(state)); } catch { /* stockage plein : on garde en mémoire */ } emit(); }

/** Suivre la file (nombre en attente, refus à montrer). */
export function watchOffline(listener: (s: State) => void): () => void {
  listeners.add(listener); void load().then(() => listener(state));
  return () => { listeners.delete(listener); };
}
export async function clearRefused() { await load(); state = { ...state, refused: [] }; await save(); }

/** Position GPS SANS réseau, avec l'heure du satellite (fix GPS), que la personne ne peut pas régler. */
async function locateOffline(): Promise<{ geo: OfflinePunchInput['geo']; geoError: OfflinePunchInput['geoError']; gpsAt: string | null }> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) return { geo: null, geoError: 'DENIED', gpsAt: null };
    // Sans données mobiles, le premier repérage GPS peut prendre plus longtemps.
    const v = await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 45_000))]);
    if (v.coords.accuracy === null) return { geo: null, geoError: 'UNAVAILABLE', gpsAt: null };
    return { geo: { lat: v.coords.latitude, lng: v.coords.longitude, accuracy: Math.min(100_000, Math.max(0, v.coords.accuracy)) }, geoError: null, gpsAt: v.timestamp ? new Date(v.timestamp).toISOString() : null };
  } catch { return { geo: null, geoError: 'UNAVAILABLE', gpsAt: null }; }
}

/** Garde un pointage fait sans réseau. Renvoie un message d'erreur si c'est impossible. */
export async function saveOfflinePunch(type: PunchType, photo: string | null = null, livenessFrames: string[] = []): Promise<{ ok: true; at: string } | { ok: false; message: string }> {
  await load();
  const where = await locateOffline();
  if (!where.geo) return { ok: false, message: where.geoError === 'DENIED' ? 'Autorisez la localisation pour pointer.' : 'Position GPS introuvable. Sortez la tête d’un bâtiment ou approchez-vous d’une fenêtre, puis réessayez.' };
  const base = { offlineId: Crypto.randomUUID(), type, deviceAt: new Date().toISOString(), gpsAt: where.gpsAt, geo: where.geo, geoError: null, photo, livenessFrames };
  const proof = await signOffline(offlinePunchPayload(base));
  if (!proof) return { ok: false, message: 'Ce téléphone n’a jamais pointé en ligne : le pointage hors ligne n’est pas encore possible. Prévenez les RH.' };
  const pending: PendingPunch = { ...OfflinePunchInput.parse({ ...base, ...proof }), savedAt: new Date().toISOString() };
  state = { ...state, pending: [...state.pending, pending] };
  await save();
  return { ok: true, at: pending.gpsAt ?? pending.deviceAt };
}

/** Envoie ce qui attend. Garde un pointage tant que le réseau manque ; l'abandonne s'il est refusé (avec le motif). */
export async function flushOffline(): Promise<void> {
  await load();
  if (flushing || !state.pending.length) return;
  flushing = true;
  try {
    for (const p of [...state.pending]) {
      const { savedAt: _saved, ...body } = p;
      try { await api('POST', '/presence/offline-punch', body); }
      catch (e) {
        if (e instanceof ApiError && e.status !== 0 && e.status < 500 && e.status !== 401) {
          state = { ...state, refused: [...state.refused, { type: p.type, at: p.gpsAt ?? p.deviceAt, message: e.message }] };
        } else break; // toujours hors ligne (ou serveur indisponible, ou session à refaire) : on réessaiera
      }
      state = { ...state, pending: state.pending.filter((x) => x.offlineId !== p.offlineId) };
      await save();
    }
  } finally { flushing = false; }
}

/** À lancer une fois connecté : envoi à l'ouverture, au retour dans l'app et toutes les minutes. */
export function startOfflineSync(): () => void {
  void flushOffline();
  const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void flushOffline(); });
  const timer = setInterval(() => { void flushOffline(); }, 60_000);
  return () => { sub.remove(); clearInterval(timer); };
}
