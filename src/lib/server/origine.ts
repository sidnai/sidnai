/** Origine publique de la requête courante et base des QR codes imprimés. */
import 'server-only';
import { headers } from 'next/headers';
import { baseQrImpression, origineDepuisEntetes } from '@/lib/prospection/crm';
import { loadSettings, settingString } from '@/lib/server/settings';

/** Origine de la requête courante (derrière un proxy : en-têtes x-forwarded-*). */
export async function origineRequete(): Promise<string> {
  const h = await headers();
  return origineDepuisEntetes((n) => h.get(n));
}

/**
 * Base des QR codes à imprimer : PROSPECTION_URL_BASE, sinon (hors
 * production) l'origine de la requête + /eligibilite. En production sans
 * paramètre : `erreur` renseignée, à renvoyer en 409.
 */
export async function baseQrPourImpression() {
  const settings = await loadSettings();
  return baseQrImpression(
    settingString(settings, 'PROSPECTION_URL_BASE'),
    await origineRequete(),
    process.env.NODE_ENV === 'production',
  );
}
