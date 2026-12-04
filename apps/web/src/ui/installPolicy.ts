// Quand proposer d'installer KIT-Pulse comme app (PWA) après la connexion. Logique pure, testée à part.

export const PROMPT_KEY = 'kitpulse.pwa.prompt';
export const SNOOZE_DAYS = 7;
const DAY_MS = 86_400_000;

/** Choix mémorisé sur ce navigateur : « plus tard » jusqu'à une date, « jamais », ou « installée ». */
export type InstallPref = { state: 'later'; until: number } | { state: 'never' } | { state: 'installed' } | null;

export function parsePref(raw: string | null): InstallPref {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { state?: string; until?: unknown };
    if (v.state === 'never' || v.state === 'installed') return { state: v.state };
    if (v.state === 'later' && typeof v.until === 'number') return { state: 'later', until: v.until };
  } catch { /* valeur abîmée : on repart de zéro */ }
  return null;
}

export const laterPref = (now: number): InstallPref => ({ state: 'later', until: now + SNOOZE_DAYS * DAY_MS });

/** Faut-il ouvrir la fenêtre de proposition ? */
export function shouldPropose(o: { installed: boolean; capable: boolean; shownThisSession: boolean; pref: InstallPref; now: number }): boolean {
  if (o.installed || !o.capable || o.shownThisSession) return false;
  if (!o.pref) return true;
  if (o.pref.state === 'later') return o.now >= o.pref.until;
  return false; // « jamais » ou déjà installée
}
