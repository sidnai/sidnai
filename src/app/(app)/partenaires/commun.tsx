import 'server-only';
import Link from 'next/link';
import { headers } from 'next/headers';
import { loadSettings, settingString } from '@/lib/server/settings';
import { baseUrlQr } from '@/lib/prospection/crm';

/** Origine de la requête courante (derrière un proxy : en-têtes x-forwarded-*). */
export async function origineRequete(): Promise<string> {
  const h = await headers();
  const hote = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (hote.startsWith('localhost') || hote.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${hote}`;
}

/** Adresse du simulateur : PROSPECTION_URL_BASE, sinon origine + /eligibilite. */
export async function baseSimulateur(origine?: string): Promise<string> {
  const settings = await loadSettings();
  return baseUrlQr(settingString(settings, 'PROSPECTION_URL_BASE'), origine ?? (await origineRequete()));
}

export function Message({ texte }: { texte?: string }) {
  if (!texte) return null;
  return (
    <div className="alerte alerte-info" role="status">
      {texte.slice(0, 300)}
    </div>
  );
}

export function AvertissementConvention() {
  return (
    <div className="alerte alerte-attention" role="note">
      <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-black">
        !
      </span>
      <span>
        <strong>Aucune commission ne peut être versée sans convention écrite.</strong> Renseignez la date de signature
        et les conditions dès que la convention est signée.
      </span>
    </div>
  );
}

export function RetourListe() {
  return (
    <Link href="/partenaires" className="text-sm text-encre-500 hover:underline">
      ← Partenaires
    </Link>
  );
}
