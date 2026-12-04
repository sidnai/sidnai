import Image from 'next/image';
import { loadSettings, settingString } from '@/lib/server/settings';
import { MENTION_CONSENTEMENT_THERMOGRAPHIE, TEXTE_CONSENTEMENT } from './consentement';
import { FormulaireSimulateur } from './formulaire';
import { BandeauPartenaire } from './bandeau';
import { partenaireActifParCode } from './partenaire';
import { canalPublicAutorise } from '@/lib/prospection/partenaires';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pompe à chaleur : vérifiez votre éligibilité — Groupe FOURIER' };

/**
 * Simulateur public d'éligibilité — destination du QR code du canal 1 (?z=)
 * et des liens partenaires des canaux 3 à 7 et du parrainage (?p=).
 * Page sans authentification : elle n'affiche aucune donnée existante, hormis
 * le nom d'un partenaire actif dont le code figure dans le lien.
 */
export default async function PageEligibilite({
  searchParams,
}: {
  searchParams: Promise<{ z?: string; p?: string; c?: string }>;
}) {
  const { z, p, c } = await searchParams;
  const codeZone = /^[A-Z0-9-]{1,40}$/i.test(z ?? '') ? z! : '';
  // ?c= (ex. c=PRESSE depuis le widget) : seuls les canaux de la liste blanche
  // publique sont retenus ; toute autre valeur est ignorée (revérifié côté serveur).
  const canal = canalPublicAutorise(c) ?? undefined;
  const [settings, partenaire] = await Promise.all([
    loadSettings().catch(() => new Map<string, string>()),
    partenaireActifParCode(typeof p === 'string' ? p : null).catch(() => null),
  ]);
  const raison = settingString(settings, 'COMPANY_NAME') ?? 'Groupe FOURIER';
  const siret = settingString(settings, 'COMPANY_SIRET');
  const rge = settingString(settings, 'COMPANY_RGE_LABEL');

  return (
    <main className="min-h-dvh bg-encre-50 px-4 py-8">
      <div className="mx-auto w-full max-w-lg">
        <div className="mb-6 flex justify-center">
          <Image src="/logo-groupe-fourier.png" alt={raison} width={1303} height={384} priority className="h-10 w-auto" />
        </div>
        {partenaire && <BandeauPartenaire nom={partenaire.nom} type={partenaire.type} raison={raison} />}
        <h1 className="text-center text-2xl font-bold text-encre-900">
          Remplacer votre chaudière par une pompe à chaleur
        </h1>
        <p className="mt-2 text-center text-sm text-encre-600">
          Les foyers aux revenus modestes et très modestes peuvent avoir droit à la prime CEE et, selon les cas, à
          MaPrimeRénov&apos;. Le montant dépend de vos revenus et de votre logement. Vérifiez en 2 minutes.
        </p>

        <div className="carte mt-6 p-5">
          <FormulaireSimulateur
            codeZone={codeZone}
            consentement={TEXTE_CONSENTEMENT}
            mentionConsentement={canal === 'THERMOGRAPHIE' ? MENTION_CONSENTEMENT_THERMOGRAPHIE : undefined}
            canal={canal}
            codePartenaire={partenaire?.code}
          />
        </div>

        <footer className="mt-6 space-y-1 text-center text-xs leading-relaxed text-encre-500">
          <p>
            {raison} est une entreprise privée{siret ? ` (SIRET ${siret})` : ''}
            {rge ? `, qualification RGE ${rge}` : ''}. Ce service n’émane ni de l’État, ni de l’ANAH, ni de France
            Rénov&apos;. Le service public France Rénov&apos; peut aussi vous conseiller : france-renov.gouv.fr
          </p>
          <p>
            Vos droits (accès, rectification, effacement, opposition) : contactez {raison}. Réclamation : cnil.fr.
          </p>
        </footer>
      </div>
    </main>
  );
}
