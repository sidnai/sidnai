import { getSessionUser } from '@/lib/auth/session';
import { chargerOpportunite, etapesCompletes } from '@/lib/server/opportunites';
import { loadAidSchemes, loadDiscount, loadPriceRules } from '@/lib/server/snapshots';
import { getCrmSettings } from '@/lib/server/settings';
import { calculateAids } from '@/lib/engines/aids';
import { calculatePricing } from '@/lib/engines/pricing';
import { buildFinancialBlock } from '@/lib/engines/financial';
import { estIleDeFrance } from '@/lib/geo';
import { Progression } from '@/components/progression';
import { FormulaireFoyer } from '@/components/formulaire-foyer';
import { ResultatAides } from '@/components/resultat-aides';
import { enregistrerFoyer } from '../../actions';

export default async function PageAides({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await getSessionUser())!;
  const opportunite = await chargerOpportunite(id, user);
  const settings = await getCrmSettings();

  const household = opportunite.customer.household;
  const systemType = opportunite.systemType ?? 'AIR_EAU';

  // Le calcul n'est lancé que lorsque le foyer est renseigné : on n'affiche
  // jamais un montant d'aide « par défaut ».
  let resultat = null;
  if (household) {
    const [schemes, priceRules, discount] = await Promise.all([
      loadAidSchemes(systemType),
      loadPriceRules(),
      loadDiscount(systemType),
    ]);

    const aids = calculateAids({
      household: {
        peopleCount: household.peopleCount,
        taxableIncomeCents: household.taxableIncomeCents,
        ileDeFrance: household.ileDeFrance,
      },
      systemType,
      heatedAreaM2: opportunite.property.heatedAreaM2,
      includesThermodynamicTank: opportunite.property.domesticHotWater === 'BALLON_THERMODYNAMIQUE',
      incomeThresholdScheme: schemes.incomeThresholds,
      mprScheme: schemes.mpr,
      ceeScheme: schemes.cee,
    });

    // Reste à charge PRÉVISIONNEL : sur le prix de base seul, sans options.
    const pricing = calculatePricing({
      systemType,
      heatedAreaM2: opportunite.property.heatedAreaM2,
      powerSupply: opportunite.property.electrical?.powerSupply ?? null,
      splitCount: null,
      selectedOptionCodes: [],
      priceRules,
    });

    const financial =
      pricing.baseLine !== null
        ? buildFinancialBlock({
            salePriceCents: pricing.salePriceCents,
            discount,
            mprAmountCents: aids.mprAmountCents,
            ceeAmountCents: aids.ceeAmountCents,
            issuedAt: new Date(),
            quoteValidityDays: settings.quoteValidityDays,
          })
        : null;

    resultat = { aids, financial, pricingWarnings: pricing.warnings };
  }

  const action = enregistrerFoyer.bind(null, id);
  const zoneDeduite = estIleDeFrance(opportunite.property.department);

  return (
    <div className="space-y-4">
      <Progression opportuniteId={id} etapeCourante="AIDES" etapesCompletes={etapesCompletes(opportunite)} />

      <FormulaireFoyer
        action={action}
        valeurs={{
          peopleCount: household?.peopleCount ?? null,
          taxableIncomeCents: household?.taxableIncomeCents ?? null,
          ileDeFrance: household?.ileDeFrance ?? zoneDeduite,
        }}
        departement={opportunite.property.department}
        zoneDeduite={zoneDeduite}
      />

      {resultat && (
        <ResultatAides
          aids={resultat.aids}
          financial={resultat.financial}
          pricingWarnings={resultat.pricingWarnings}
          opportuniteId={id}
          heatedAreaM2={opportunite.property.heatedAreaM2}
        />
      )}
    </div>
  );
}
