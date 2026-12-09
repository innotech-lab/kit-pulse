import { siteTime } from './clock.ts';
// Messages d'erreur clairs, partagés par le web et l'app : chaque erreur s'affiche dans une fenêtre avec un titre,
// le message, et ce qu'il faut faire. Les pages continuent d'afficher un simple texte d'erreur : la fenêtre retrouve
// le code d'origine grâce à rememberError(), appelé par l'appel API quand le serveur refuse.

export type ErrorKind = 'network' | 'login' | 'session' | 'rights' | 'place' | 'punch' | 'input' | 'conflict' | 'server' | 'other';
export interface ErrorInfo {
  code: string; status: number; message: string; details?: unknown;
  /** Référence à donner à l'administration : celle du serveur, ou une référence de l'appareil si le serveur n'a rien reçu. */
  ref?: string; method?: string; path?: string; /** Heure (ISO, heure du serveur) */ at?: string;
}
export interface ErrorView {
  kind: ErrorKind; title: string; message: string; hint: string | null;
  /** Ligne technique, ex. « Réf. K7F3QA · OFFLINE · POST /presence/punch · 10:42:13 » ; null pour une erreur de saisie locale. */
  reference: string | null;
}

/* ---------- Mémoire des dernières erreurs reçues (message affiché → code) ---------- */
const recent = new Map<string, ErrorInfo>();
export function rememberError(info: ErrorInfo): void {
  recent.delete(info.message); recent.set(info.message, info);
  if (recent.size > 30) recent.delete(recent.keys().next().value!);
}
export const lookupError = (message: string): ErrorInfo | null => recent.get(message) ?? null;

/* ---------- Références et signalement des échecs réseau ---------- */
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Référence créée par l'appareil quand le serveur n'a pas répondu (préfixe L- pour « locale »). */
export function localRef(): string { let r = 'L-'; for (let i = 0; i < 6; i++) r += REF_ALPHABET[Math.floor(Math.random() * REF_ALPHABET.length)]; return r; }
export interface ClientErrorReport { ref: string; at: string; code: string; status: number; method?: string; path?: string; message?: string }
const toReport: ClientErrorReport[] = [];
/** Échec réseau à signaler au serveur dès que la connexion revient (POST /errors/client). */
export function queueErrorReport(info: ErrorInfo): void {
  if (!info.ref) return;
  toReport.push({ ref: info.ref, at: info.at ?? new Date().toISOString(), code: info.code, status: info.status, method: info.method, path: info.path, message: info.message });
  if (toReport.length > 20) toReport.shift();
}
export const takeErrorReports = (): ClientErrorReport[] => toReport.splice(0, toReport.length);
/** Remet des signalements en file si leur envoi a échoué. */
export function requeueErrorReports(list: ClientErrorReport[]): void { toReport.unshift(...list); toReport.splice(20); }
function referenceOf(info: ErrorInfo): string | null {
  if (info.status === -1 && !info.ref) return null; // erreur détectée sur l'appareil (champ vide…) : rien à remonter
  const parts = [info.ref ? `Réf. ${info.ref}` : null, info.status > 0 ? `${info.code} ${info.status}` : info.code, info.method && info.path ? `${info.method} ${info.path}` : null, info.at ? siteTime(info.at, true) : null];
  return parts.filter(Boolean).join(' · ');
}

/* ---------- Champs du formulaire, pour « Données invalides » ---------- */
const FIELDS: Record<string, string> = {
  email: 'l’adresse e-mail', password: 'le mot de passe', current: 'le mot de passe actuel', next: 'le nouveau mot de passe',
  reason: 'le motif', note: 'le motif', workDate: 'la date', date: 'la date', kind: 'le type', title: 'le titre', description: 'la description',
  startDate: 'la date de début', endDate: 'la date de fin', startsAt: 'l’heure de début', endsAt: 'l’heure de fin', startTime: 'l’heure de début',
  endTime: 'l’heure de fin', letter: 'la lettre', fullName: 'le nom', badgeId: 'l’ID KiT Hub', role: 'le rôle', photo: 'la photo',
  assigneeId: 'la personne', dueDate: 'l’échéance', location: 'le lieu', label: 'le nom', status: 'le statut',
};
function fieldsOf(details: unknown): string[] {
  if (!Array.isArray(details)) return [];
  const names = details.map((d) => String((d as { path?: string }).path ?? '').split('.')[0]!).filter(Boolean).map((p) => FIELDS[p] ?? null).filter((x): x is string => !!x);
  return [...new Set(names)];
}

/* ---------- Le catalogue ---------- */
type Entry = { kind: ErrorKind; title: string; message?: string; hint?: string };
const CATALOG: Record<string, Entry> = {
  // Connexion
  OFFLINE: { kind: 'network', title: 'Pas de connexion', message: 'Le serveur KIT-Pulse est injoignable.', hint: 'Vérifiez le Wi-Fi ou les données mobiles, puis réessayez.' },
  ACCOUNT_DISABLED: { kind: 'login', title: 'Compte désactivé', message: 'Votre compte KiT Hub a été désactivé : vous ne pouvez plus vous connecter.', hint: 'Si vous pensez que c’est une erreur, contactez la RH ou l’administration.' },
  BAD_CREDENTIALS: { kind: 'login', title: 'E-mail ou mot de passe incorrect', message: 'Aucun compte ne correspond à cette adresse et à ce mot de passe.', hint: 'Vérifiez l’orthographe de l’adresse et les majuscules du mot de passe. Mot de passe oublié : demandez à l’administration de le réinitialiser.' },
  INACTIVE_USER: { kind: 'login', title: 'Compte désactivé', hint: 'Contactez l’administration pour le réactiver.' },
  TOO_MANY_ATTEMPTS: { kind: 'login', title: 'Trop de tentatives', message: 'Plusieurs mots de passe incorrects à la suite : la connexion est bloquée pendant 15 minutes.', hint: 'Patientez 15 minutes, ou demandez une réinitialisation à l’administration.' },
  UNAUTHENTICATED: { kind: 'session', title: 'Session terminée', message: 'Vous avez été déconnecté.', hint: 'Reconnectez-vous pour continuer.' },
  MUST_CHANGE_PASSWORD: { kind: 'session', title: 'Nouveau mot de passe à choisir', message: 'Votre mot de passe est temporaire.', hint: 'Choisissez votre propre mot de passe (10 caractères minimum) pour continuer.' },
  PASSWORD_UNCHANGED: { kind: 'input', title: 'Mot de passe identique', hint: 'Choisissez un mot de passe différent de l’actuel.' },
  // Droits
  FORBIDDEN: { kind: 'rights', title: 'Action non autorisée', message: 'Votre rôle ne permet pas cette action.', hint: 'Si vous pensez que c’est une erreur, contactez l’administration.' },
  CSRF: { kind: 'rights', title: 'Action refusée par sécurité', message: 'La demande n’a pas été reconnue.', hint: 'Rechargez la page et recommencez.' },
  OWN_REQUEST: { kind: 'rights', title: 'Action non autorisée', hint: 'Une autre personne des RH ou de l’administration doit s’en charger.' },
  OWN_ROLE: { kind: 'rights', title: 'Action non autorisée', hint: 'Demandez à un autre administrateur.' },
  SELF_DEACTIVATE: { kind: 'rights', title: 'Action non autorisée', hint: 'Demandez à un autre administrateur.' },
  // Lieu
  OUT_OF_SITE: { kind: 'place', title: 'Vous n’êtes pas au KiT Hub', hint: 'Le pointage se fait sur place. Départ oublié : demandez aux RH d’enregistrer votre heure réelle.' },
  GEO_REQUIRED: { kind: 'place', title: 'Localisation nécessaire' },
  GEO_IMPRECISE: { kind: 'place', title: 'Position trop imprécise' },
  // Pointage
  PHOTO_REQUIRED: { kind: 'punch', title: 'Photo nécessaire', hint: 'Autorisez la caméra : une photo est demandée à l’arrivée.' },
  PHOTO_INVALID: { kind: 'punch', title: 'Photo illisible', hint: 'Recommencez la prise de vue, bien éclairé.' },
  CHALLENGE_INVALID: { kind: 'punch', title: 'Pointage expiré', message: 'Le pointage a pris trop de temps.', hint: 'Recommencez.' },
  WRONG_ORDER: { kind: 'punch', title: 'Pointage impossible', hint: 'Actualisez la page : votre arrivée ou votre départ est peut-être déjà enregistré.' },
  WRONG_TYPE: { kind: 'punch', title: 'Pointage impossible', hint: 'Actualisez la page et recommencez.' },
  DEVICE_REQUIRED: { kind: 'punch', title: 'Téléphone non reconnu' },
  OFFLINE_FUTURE: { kind: 'punch', title: 'Heure du téléphone incorrecte' },
  OFFLINE_TOO_OLD: { kind: 'punch', title: 'Pointage trop ancien' },
  FUTURE_PUNCH: { kind: 'input', title: 'Heure dans le futur', hint: 'Choisissez une heure déjà passée.' },
  FACE_PENDING: { kind: 'conflict', title: 'Visage déjà envoyé', hint: 'Attendez la décision des RH.' },
  // Congés et saisies
  LEAVE_OVERLAP: { kind: 'conflict', title: 'Congé déjà prévu sur ces dates' },
  LEAVE_TOO_LONG: { kind: 'input', title: 'Congé trop long' },
  LEAVE_TOO_OLD: { kind: 'input', title: 'Dates trop anciennes' },
  LEAVE_NO_WORKDAY: { kind: 'input', title: 'Aucun jour de travail', message: 'Ces dates ne contiennent aucun jour travaillé.', hint: 'Choisissez d’autres dates.' },
  LEAVE_OVER: { kind: 'conflict', title: 'Congé terminé' },
  NOT_APPROVED: { kind: 'conflict', title: 'Action impossible' },
  ALREADY_REVIEWED: { kind: 'conflict', title: 'Déjà traité', hint: 'Actualisez : une autre personne a déjà pris la décision.' },
  DUPLICATE: { kind: 'conflict', title: 'Déjà enregistré' },
  EMAIL_TAKEN: { kind: 'conflict', title: 'Adresse e-mail déjà utilisée', hint: 'Chaque compte a sa propre adresse.' },
  BADGE_TAKEN: { kind: 'conflict', title: 'ID KiT Hub déjà utilisé', hint: 'Chaque personne a son propre ID.' },
  INVALID_RANGE: { kind: 'input', title: 'Dates incorrectes', hint: 'La date de fin doit suivre la date de début.' },
  INVALID_SLOT: { kind: 'input', title: 'Créneau incorrect', hint: 'L’heure de fin doit suivre l’heure de début.' },
  NOT_FOUND: { kind: 'other', title: 'Introuvable', message: 'Cet élément n’existe plus ou a été supprimé.', hint: 'Actualisez la page.' },
  TOO_LARGE: { kind: 'input', title: 'Envoi trop volumineux', message: 'Les données envoyées dépassent la taille permise.', hint: 'Réessayez ; si cela continue, donnez la référence ci-dessous à l’administration.' },
  OUT_BEFORE_IN: { kind: 'input', title: 'Heure de départ trop tôt', hint: 'Choisissez une heure après l’arrivée de la personne.' },
  NOT_IMPLEMENTED: { kind: 'server', title: 'Fonction pas encore disponible' },
};

/** Fenêtre à afficher pour une erreur : par son code (connu grâce à l'appel API), sinon par son seul message. */
export function describeError(input: ErrorInfo | string): ErrorView {
  const info: ErrorInfo = typeof input === 'string' ? lookupError(input) ?? { code: 'LOCAL', status: -1, message: input } : input;
  const view = viewOf(info);
  // Refus attendus (connexion, champ à corriger) : la personne sait quoi faire, la ligne technique serait du bruit.
  return { ...view, reference: view.kind === 'login' || view.kind === 'input' ? null : referenceOf(info) };
}
function viewOf(info: ErrorInfo): Omit<ErrorView, 'reference'> {
  const entry = CATALOG[info.code];
  if (info.code === 'INVALID_INPUT') {
    const fields = fieldsOf(info.details);
    return { kind: 'input', title: 'Informations à vérifier', message: fields.length ? `À compléter ou à corriger : ${fields.join(', ')}.` : 'Un champ est vide ou mal rempli.', hint: 'Corrigez puis envoyez de nouveau.' };
  }
  if (entry) return { kind: entry.kind, title: entry.title, message: entry.message ?? info.message, hint: entry.hint ?? null };
  if (info.status === 0) return viewOf({ ...info, code: 'OFFLINE' });
  if (info.status >= 500) return { kind: 'server', title: 'Le serveur a rencontré un problème', message: 'L’action n’a pas pu aboutir.', hint: 'Réessayez dans un instant. Si cela continue, donnez la référence ci-dessous à l’administration.' };
  if (info.status === 401) return viewOf({ ...info, code: 'UNAUTHENTICATED' });
  if (info.status === 403) return { kind: 'rights', title: 'Action non autorisée', message: info.message, hint: null };
  if (info.status === 409) return { kind: 'conflict', title: 'Action impossible', message: info.message, hint: 'Actualisez la page puis réessayez.' };
  if (info.status === 400) return { kind: 'input', title: 'Informations à vérifier', message: info.message, hint: null };
  // Erreur détectée sur l'appareil (champ vide, caméra refusée…) : le message de la page est déjà parlant.
  return { kind: 'other', title: 'Un instant', message: info.message, hint: null };
}
