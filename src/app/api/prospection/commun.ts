/** Outils communs aux exports CSV de la prospection. */
import 'server-only';
import { NextResponse } from 'next/server';
import { loadSettings, settingString } from '@/lib/server/settings';
import { baseUrlQr } from '@/lib/prospection/crm';

export async function baseQr(request: Request): Promise<string> {
  const settings = await loadSettings();
  return baseUrlQr(settingString(settings, 'PROSPECTION_URL_BASE'), new URL(request.url).origin);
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
