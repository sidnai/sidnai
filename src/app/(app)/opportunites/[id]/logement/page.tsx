import { getSessionUser } from '@/lib/auth/session';
import { chargerOpportunite, etapesCompletes } from '@/lib/server/opportunites';
import { prisma } from '@/lib/db';
import { Progression } from '@/components/progression';
import { FormulaireLogement } from '@/components/formulaire-logement';
import { enregistrerLogement } from '../../actions';

export default async function PageLogement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await getSessionUser())!;
  const opportunite = await chargerOpportunite(id, user);

  const zones = await prisma.climateBaseTemperature.findMany({
    where: { active: true },
    select: { code: true, label: true, allowedForAirAir: true, allowedForAirWater: true },
    orderBy: { code: 'asc' },
  });

  const action = enregistrerLogement.bind(null, id);

  return (
    <div>
      <Progression opportuniteId={id} etapeCourante="LOGEMENT" etapesCompletes={etapesCompletes(opportunite)} />
      <FormulaireLogement
        action={action}
        zones={zones}
        property={{
          propertyType: opportunite.property.propertyType,
          primaryResidence: opportunite.property.primaryResidence,
          livingAreaM2: opportunite.property.livingAreaM2,
          heatedAreaM2: opportunite.property.heatedAreaM2,
          ceilingHeightCm: opportunite.property.ceilingHeightCm,
          constructionYear: opportunite.property.constructionYear,
          insulationLevel: opportunite.property.insulationLevel,
          existingHeating: opportunite.property.existingHeating,
          emitterType: opportunite.property.emitterType,
          targetFlowTempC: opportunite.property.targetFlowTempC,
          domesticHotWater: opportunite.property.domesticHotWater,
          climateZoneCode: opportunite.property.climateZoneCode,
        }}
        electrical={{
          powerSupply: opportunite.property.electrical?.powerSupply ?? null,
          subscribedPowerKva: opportunite.property.electrical?.subscribedPowerKva ?? null,
          pdlPrm: opportunite.property.electrical?.pdlPrm ?? null,
          linkyMeter: opportunite.property.electrical?.linkyMeter ?? null,
          meterSerialNumber: opportunite.property.electrical?.meterSerialNumber ?? null,
          panelObservations: opportunite.property.electrical?.panelObservations ?? null,
        }}
      />
    </div>
  );
}
