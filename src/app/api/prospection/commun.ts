/** Outils communs aux exports CSV de la prospection. */
import 'server-only';
import { NextResponse } from 'next/server';
import { baseQrPourImpression } from '@/lib/server/origine';

/**
 * Base des QR codes d'un export : PROSPECTION_URL_BASE, sinon l'origine
 * publique de la requête (x-forwarded-host derrière un proxy) en
 * développement. En production sans paramètre : réponse 409 à renvoyer telle quelle.
 */
export async function baseQr(): Promise<string | NextResponse> {
  const r = await baseQrPourImpression();
  if (r.erreur !== null) return erreurUrlSimulateur(r.erreur);
  return r.base;
}

export function erreurUrlSimulateur(message: string): NextResponse {
  return new NextResponse(message, { status: 409, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

export function reponseCsv(csv: string, nomFichier: string): NextResponse {
  return new NextResponse(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${nomFichier}"`,
      'cache-control': 'no-store',
    },
  });
}

/** Nom de fichier sûr à partir du nom de la vague. */
export function slug(nom: string): string {
  return (
    nom
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'vague'
  );
}
