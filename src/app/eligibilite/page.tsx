import Image from 'next/image';
import { loadSettings, settingString } from '@/lib/server/settings';
import { TEXTE_CONSENTEMENT } from './consentement';
import { FormulaireSimulateur } from './formulaire';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pompe à chaleur : vérifiez votre éligibilité — Rapide Chauffage' };

/**
 * Simulateur public d'éligibilité — destination du QR code du canal 1.
 * Page sans authentification : elle n'affiche aucune donnée existante.
 */
export default async function PageEligibilite({
  searchParams,
}: {
  searchParams: Promise<{ z?: string }>;
}) {
  const { z } = await searchParams;
  const codeZone = /^[A-Z0-9-]{1,40}$/i.test(z ?? '') ? z! : '';
  const settings = await loadSettings().catch(() => new Map<string, string>());
  const raison = settingString(settings, 'COMPANY_NAME') ?? 'Rapide Chauffage';
  const siret = settingString(settings, 'COMPANY_SIRET');
  const rge = settingString(settings, 'COMPANY_RGE_LABEL');

  return (
    <main className="min-h-dvh bg-encre-50 px-4 py-8">
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-6 flex justify-center">
          <Image src="/logo-rapide-chauffage.png" alt={raison} width={1303} height={384} priority className="h-10 w-auto" />
        </div>
        <h1 className="text-center text-2xl font-bold text-encre-900">
          Remplacer votre chaudière par une pompe à chaleur
        </h1>
        <p className="mt-2 text-center text-sm text-encre-600">
          Pour les foyers aux revenus modestes et très modestes, la prime CEE et, selon les cas, MaPrimeRénov&apos;
          financent une grande partie des travaux. Vérifiez en 2 minutes.
        </p>

        <div className="carte mt-6 p-5">
          <FormulaireSimulateur codeZone={codeZone} consentement={TEXTE_CONSENTEMENT} />
        </div>

        <footer className="mt-6 space-y-1 text-center text-xs leading-relaxed text-encre-500">
          <p>
            {raison} est une entreprise privée{siret ? ` (SIRET ${siret})` : ''}
            {rge ? `, qualification RGE ${rge}` : ''}. Ce service n’émane ni de l’État, ni de l’ANAH, ni de France
            Rénov&apos;. Conseil public gratuit : france-renov.gouv.fr — 0 808 800 700.
          </p>
          <p>
            Vos droits (accès, rectification, effacement, opposition) : contactez {raison}. Réclamation : cnil.fr.
          </p>
        </footer>
      </div>
    </main>
  );
}
