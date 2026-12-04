import Image from 'next/image';
import { loadSettings, settingString } from '@/lib/server/settings';
import { MENTION_CONSENTEMENT_THERMOGRAPHIE, TEXTE_CONSENTEMENT } from '../eligibilite/consentement';
import { FormulaireSimulateur } from '../eligibilite/formulaire';
import { BandeauPartenaire } from '../eligibilite/bandeau';
import { partenaireActifParCode } from '../eligibilite/partenaire';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Image thermique de votre façade, sur demande — Groupe FOURIER' };

/**
 * Canal 7 — thermographie SUR DEMANDE. Aucune façade n'est photographiée sans
 * la demande préalable de l'occupant : la page sert à recueillir cette demande.
 */
export default async function PageThermographie({
  searchParams,
}: {
  searchParams: Promise<{ p?: string }>;
}) {
  const { p } = await searchParams;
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
          Recevez sur demande une image thermique de votre façade
        </h1>
        <p className="mt-2 text-center text-sm text-encre-600">
          Une image thermique montre où votre logement perd de la chaleur. Elle aide à juger si une pompe à chaleur
          est adaptée et quels travaux méritent d’être faits avant.
        </p>

        <div className="carte mt-6 space-y-2 p-5 text-sm text-encre-700">
          <p className="font-bold text-encre-900">Rien n’est photographié sans votre demande.</p>
          <p>
            Nous ne réalisons aucune image d’un logement dont l’occupant ne l’a pas demandée. Seule la façade de votre
            logement est concernée, à une date convenue avec vous lors du rappel. Les conditions de la prestation vous
            sont précisées à ce moment-là, avant tout rendez-vous.
          </p>
          <p>
            L’image vous est remise et n’est utilisée que pour l’étude de votre projet. Vous pouvez en demander
            l’effacement à tout moment.
          </p>
        </div>

        <div className="carte mt-4 p-5">
          <p className="mb-4 text-sm text-encre-600">
            Indiquez d’abord votre situation, puis vos coordonnées pour être rappelé.
          </p>
          <FormulaireSimulateur
            codeZone=""
            consentement={TEXTE_CONSENTEMENT}
            mentionConsentement={MENTION_CONSENTEMENT_THERMOGRAPHIE}
            canal="THERMOGRAPHIE"
            codePartenaire={partenaire?.code}
            titreBouton="Demander mon image thermique"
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
