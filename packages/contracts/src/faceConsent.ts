// Lettre de consentement à l'enregistrement du visage, partagée par le serveur, le web et le mobile.
// Toute modification du texte doit changer FACE_CONSENT_VERSION : le serveur garde la version acceptée.
import { z } from 'zod';

export const FACE_CONSENT_VERSION = '2026-12-v1';

export const FACE_CONSENT_TITLE = 'Consentement à l’enregistrement de mon visage';

/** Paragraphes de la lettre (dans l'ordre). */
export const FACE_CONSENT_TEXT: { heading: string; body: string }[] = [
  {
    heading: 'Pourquoi',
    body: 'KiT Hub utilise la reconnaissance du visage pour confirmer que c’est bien moi qui pointe mon arrivée sur KIT-Pulse. Elle sert uniquement au pointage, et à rien d’autre.',
  },
  {
    heading: 'Ce qui est enregistré',
    body: 'À partir de quatre photos prises par l’application, le système calcule une empreinte de mon visage : une suite de nombres qui ne permet pas de reconstituer une photo. Seule cette empreinte est conservée.',
  },
  {
    heading: 'Les photos',
    body: 'Les quatre photos sont montrées une seule fois aux Ressources humaines ou à l’administration pour qu’elles valident mon enregistrement, puis elles sont supprimées dès leur décision. Les photos prises lors de mes pointages sont supprimées au bout de 7 jours.',
  },
  {
    heading: 'Qui y a accès',
    body: 'L’empreinte n’est ni partagée ni vendue. Seules les Ressources humaines et l’administration de KiT Hub voient l’état de mon enregistrement et les indices de mes pointages.',
  },
  {
    heading: 'Combien de temps',
    body: 'L’empreinte est conservée tant que mon compte est actif. Elle est supprimée automatiquement si mon compte est désactivé.',
  },
  {
    heading: 'Mes droits',
    body: 'Mon accord est libre. Je peux le retirer à tout moment depuis l’application : mon empreinte est alors supprimée immédiatement. Si je refuse, mes arrivées restent vérifiées par les Ressources humaines, sans reconnaissance du visage.',
  },
];

export const FACE_CONSENT_ACCEPT = 'J’ai lu cette lettre et j’accepte l’enregistrement de mon visage pour le pointage.';

const jpeg = z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/).max(400_000);
/** Auto-enregistrement : la personne envoie ses photos et la version de la lettre qu'elle a acceptée. */
export const FaceSelfEnrollInput = z.object({ photos: z.array(jpeg).min(3).max(5), consentVersion: z.literal(FACE_CONSENT_VERSION) });
export type FaceSelfEnrollInput = z.infer<typeof FaceSelfEnrollInput>;

export const FaceRequestStatus = z.enum(['PENDING', 'APPROVED', 'REJECTED']);
/** Mon visage : enregistré (validé) ou non, et ma dernière demande. */
export const MyFaceStatus = z.object({
  enrolled: z.boolean(), enrolledAt: z.string().nullable(), consentVersion: z.string().nullable(),
  request: z.object({ id: z.number().int(), status: FaceRequestStatus, createdAt: z.string(), reviewNote: z.string().nullable() }).nullable(),
});
export type MyFaceStatus = z.infer<typeof MyFaceStatus>;

/** Demande à valider par les RH ou l'administration. */
export const FaceRequest = z.object({
  id: z.number().int(), userId: z.number().int(), fullName: z.string(), badgeId: z.string(),
  createdAt: z.string(), samples: z.number().int(), photos: z.number().int(), alreadyEnrolled: z.boolean(),
});
export type FaceRequest = z.infer<typeof FaceRequest>;

export const FaceDecisionInput = z.object({ status: z.enum(['APPROVED', 'REJECTED']), note: z.string().trim().max(300).nullable().default(null) })
  .refine((d) => d.status === 'APPROVED' || (d.note ?? '').length >= 3, { message: 'Indiquez le motif du refus.', path: ['note'] });
export type FaceDecisionInput = z.infer<typeof FaceDecisionInput>;
