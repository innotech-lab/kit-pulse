// GELE : Daniel.
export interface Config {
  production: boolean; host: string; port: number; timezone: string; sessionHours: number;
  /** App mobile (téléphone personnel) : session longue, prolongée à chaque utilisation. */
  mobileSessionDays: number;
  /** Developpement : appareils web approuves d office (interdit en production). */
  autoApproveDevices: boolean;
  /** Notifications push des téléphones : toujours en production ; ailleurs seulement avec PUSH_ENABLED=true (démo). */
  pushEnabled: boolean;
  /** Proxy HTTPS de confiance (ex. loopback pour nginx sur la meme machine) ; vide = aucun. */
  trustProxy: string;
  /** Photos d'arrivee (gardees 7 jours). */
  photosDir: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  if (production && env.DEV_AUTO_APPROVE_DEVICES === 'true') throw new Error('DEV_AUTO_APPROVE_DEVICES est interdit en production.');
  return {
    production, host: env.API_HOST || '127.0.0.1', port: Number(env.API_PORT || 4000),
    timezone: env.APP_TIMEZONE || 'Africa/Bujumbura', sessionHours: Number(env.SESSION_TTL_HOURS || 12), mobileSessionDays: Number(env.MOBILE_SESSION_DAYS || 90),
    autoApproveDevices: !production && env.DEV_AUTO_APPROVE_DEVICES === 'true',
    pushEnabled: production || env.PUSH_ENABLED === 'true',
    trustProxy: env.TRUST_PROXY ?? '',
    photosDir: env.PHOTOS_DIR || './data/photos',
  };
}
