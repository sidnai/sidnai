import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite, devisCourant, etapesCompletes } from '@/lib/server/opportunites';
import { calculerDevis, lireConfiguration } from '@/lib/server/devis';
import { Progression } from '@/components/progression';
import { Alertes, Carte } from '@/components/ui';
import { SelectionMateriel } from '@/components/selection-materiel';

export default async function PageSolution({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const { version } = devisCourant(opportunite);
  const configuration = lireConfiguration(version?.snapshot ?? null);
  const calcul = await calculerDevis(opportunite, configuration);

  const sizing = opportunite.sizings[0] ?? null;
  const proposes = (sizing?.results ?? [])
    .filter((r) => r.proposedProductId)
    .map((r) => r.proposedProductId as string);

  // Le moteur propose ; le commercial décide. La proposition est mise en avant
  // mais toutes les références actives du catalogue restent sélectionnables.
  const famillesPrincipales =
    calcul.systemType === 'AIR_EAU'
      ? ['PAC_AIR_EAU_GROUPE_EXTERIEUR', 'PAC_AIR_EAU_UNITE_INTERIEURE']
      : ['PAC_AIR_AIR_MONOSPLIT', 'PAC_AIR_AIR_GROUPE_EXTERIEUR', 'PAC_AIR_AIR_UNITE_INTERIEURE'];

  const catalogue = calcul.produits.filter((p) => famillesPrincipales.includes(p.family));

  return (
    <div className="space-y-4">
      <Progression opportuniteId={id} etapeCourante="SOLUTION" etapesCompletes={etapesCompletes(opportunite)} />

      {sizing && (
        <Carte titre="Proposition du dimensionnement">
          <p className="text-sm text-encre-500">
            {sizing.requiredPowerW
              ? `Puissance requise estimée : ${sizing.requiredPowerW} W.`
              : 'Le dimensionnement n’a pas pu établir de puissance requise.'}{' '}
            {sizing.status !== 'CONFORME' &&
              'La référence retenue devra être confirmée par le référent technique.'}
          </p>
          <Link href={`/opportunites/${id}/dimensionnement`} className="btn btn-discret mt-2 text-xs">
            Revoir le dimensionnement
          </Link>
        </Carte>
      )}

      <SelectionMateriel
        opportuniteId={id}
        systeme={calcul.systemType}
        catalogue={catalogue.map((p) => ({
          id: p.id,
          family: p.family,
          brand: p.brand,
          range: p.range,
          model: p.model,
          commercialRef: p.commercialRef,
          articleCode: p.articleCode ?? null,
          heatingPowerW: p.heatingPowerW,
          powerSupply: p.powerSupply,
          recommande: proposes.includes(p.id),
        }))}
        selection={configuration.selectedProductIds}
        tarifsMonoSplit={tarifsMonoSplit(calcul)}
        tarifMonoSplitChoisi={configuration.monoSplitPriceCode}
      />

      <Alertes warnings={calcul.warnings.filter((w) => w.level === 'BLOQUANT')} />

      <Link href={`/opportunites/${id}/prix`} className="btn btn-principal btn-large">
        Continuer vers le prix
      </Link>
    </div>
  );
}

/**
 * Air/Air mono-split : deux tarifs existent (3,5 kW et 5 kW). Le choix est
 * explicite — le moteur ne devine jamais lequel appliquer.
 */
function tarifsMonoSplit(calcul: Awaited<ReturnType<typeof calculerDevis>>) {
  if (calcul.systemType !== 'AIR_AIR') return [];
  return calcul.priceRules
    .filter((r) => r.kind === 'BASE' && r.conditions?.splitCount === 1)
    .map((r) => ({
      code: r.code,
      label: r.label,
      amountCents: r.amountCents,
      articleCode: r.conditions?.articleCode ?? null,
      description: r.description ?? null,
    }));
}
