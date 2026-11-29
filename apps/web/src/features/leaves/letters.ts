// Modeles de lettre par type de conge : la personne relit, ajuste si besoin, et envoie. « Autre » : lettre libre.
import type { LeaveKind } from '@kit-pulse/contracts';

const fr = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000) + 1;

/** « du 14 décembre 2026 au 18 décembre 2026 (5 jours calendaires) », ou un repere a completer. */
function periodOf(start: string, end: string): string {
  if (!start || !end || start > end) return 'du [date de début] au [date de fin]';
  if (start === end) return `le ${fr(start)}`;
  const n = days(start, end);
  return `du ${fr(start)} au ${fr(end)} inclus, soit ${n} jours calendaires`;
}

const OPEN = 'Madame, Monsieur,';
const CLOSE = 'Dans l’attente de votre réponse, je vous prie d’agréer, Madame, Monsieur, l’expression de mes salutations distinguées.';

const BODY: Record<Exclude<LeaveKind, 'OTHER'>, (p: string) => string> = {
  ANNUAL: (p) => `J’ai l’honneur de solliciter un congé annuel ${p}.

Avant mon départ, je veillerai à terminer ou à transmettre mes tâches en cours afin d’assurer la continuité du travail de l’équipe. Je resterai joignable en cas d’urgence.`,
  SICK: (p) => `Je vous informe que mon état de santé ne me permet pas d’assurer mon service et je sollicite à ce titre un congé maladie ${p}.

Je transmettrai le certificat médical correspondant aux Ressources humaines dans les meilleurs délais.`,
  MATERNITY: (p) => `J’ai l’honneur de solliciter un congé de maternité ${p}, conformément aux dispositions en vigueur.

Je transmettrai le certificat médical attestant de la date présumée de l’accouchement. Je veillerai, avant mon départ, à organiser la passation de mes dossiers en cours.`,
  PATERNITY: (p) => `À l’occasion de la naissance de mon enfant, j’ai l’honneur de solliciter un congé de paternité ${p}.

Je transmettrai l’acte de naissance aux Ressources humaines dès que possible. Mes tâches en cours seront organisées pour ne pas pénaliser l’équipe pendant mon absence.`,
  FAMILY: (p) => `En raison d’un événement familial ([précisez : mariage, naissance, décès d’un proche…]), j’ai l’honneur de solliciter un congé de circonstance ${p}.

Je peux fournir tout justificatif utile. Je veillerai à transmettre mes tâches en cours avant mon absence.`,
  UNPAID: (p) => `Pour des raisons personnelles, j’ai l’honneur de solliciter un congé sans solde ${p}.

J’ai bien noté que cette période ne sera pas rémunérée. Je veillerai à transmettre mes tâches en cours afin d’assurer la continuité du travail.`,
};

/** Lettre pre-remplie, ou chaine vide pour « Autre congé » (la personne ecrit elle-meme). */
export function letterTemplate(kind: LeaveKind, start: string, end: string): string {
  if (kind === 'OTHER') return '';
  return `${OPEN}\n\n${BODY[kind](periodOf(start, end))}\n\n${CLOSE}`;
}
/** Vrai si la lettre contient encore un repere a completer, ex. « [précisez …] ». */
export const hasPlaceholder = (text: string) => /\[[^\]]+\]/.test(text);
