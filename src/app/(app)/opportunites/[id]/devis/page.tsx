import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite, devisCourant, etapesCompletes } from '@/lib/server/opportunites';
import { calculerDevis, lireConfiguration } from '@/lib/server/devis';
import { Progression } from '@/components/progression';
import { Carte } from '@/components/ui';
import { BlocFinancier } from '@/components/bloc-financier';
import { ControlesDevis } from '@/components/controles-devis';
import { FormulairePaiement } from '@/components/formulaire-paiement';
import { BoutonGenererDevis } from '@/components/bouton-generer-devis';

export default async function PageDevis({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const { quote, version } = devisCourant(opportunite);
  const configuration = lireConfiguration(version?.snapshot ?? null);
  const calcul = await calculerDevis(opportunite, configuration);

  const emis = quote?.status !== 'BROUILLON' && quote !== null;
  const signe = Boolean(version?.signature);

  return (
    <div className="space-y-4">
      <Progression opportuniteId={id} etapeCourante="DEVIS" etapesCompletes={etapesCompletes(opportunite)} />

      {quote && (
        <Carte
          titre={`Devis ${quote.number}`}
          action={<span className="badge badge-neutre">Version {version?.versionNumber ?? 1}</span>}
        >
          <p className="text-sm text-encre-500">
            {signe
              ? 'Ce devis est signé. Il ne peut plus être modifié : toute évolution crée une nouvelle version.'
              : emis
                ? 'Devis émis. Vous pouvez le présenter au client puis le faire signer.'
                : "Devis en préparation. Vérifiez les contrôles avant d'éditer le document."}
          </p>
          {version && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Link
                href={`/api/devis/${version.id}/pdf`}
                target="_blank"
                rel="noopener"
                className="btn btn-secondaire text-sm"
              >
                Ouvrir le PDF
              </Link>
              {emis && !signe && (
                <Link href={`/opportunites/${id}/signature`} className="btn btn-sombre text-sm">
                  Faire signer
                </Link>
              )}
            </div>
          )}
        </Carte>
      )}

      {calcul.financial && <BlocFinancier donnees={calcul.financial} />}

      <FormulairePaiement
        opportuniteId={id}
        modeActuel={configuration.paymentMethod}
        noteActuelle={configuration.paymentNote}
        resteAChargeCents={calcul.financial?.remainingCostCents ?? 0}
        plafondEspecesCents={calcul.settings.cashPaymentLimitCents}
        desactive={signe}
      />

      <ControlesDevis rapport={calcul.checks} />

      {calcul.textesNonValides.length > 0 && (
        <div className="alerte alerte-attention">
          <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-black">!</span>
          <div>
            <p className="font-bold uppercase tracking-wide">Validation contractuelle requise</p>
            <p className="mt-0.5">
              Ces textes ne figurent pas encore sur le devis : {calcul.textesNonValides.join(', ')}.
            </p>
          </div>
        </div>
      )}

      <Carte titre="Détail du devis">
        <div className="divide-y divide-encre-100">
          {calcul.lignes.map((ligne, index) => (
            <div key={index} className="flex items-baseline justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-sm text-encre-900">{ligne.label}</p>
                {ligne.reference && <p className="text-xs text-encre-500">Réf. {ligne.reference}</p>}
              </div>
              <p className="montant shrink-0 text-sm font-semibold text-encre-700">
                {ligne.includedInBase
                  ? 'Inclus'
                  : (ligne.totalCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}
              </p>
            </div>
          ))}
        </div>
      </Carte>

      {!signe && <BoutonGenererDevis opportuniteId={id} actif={calcul.checks.canSign} dejaEmis={emis} />}
    </div>
  );
}
