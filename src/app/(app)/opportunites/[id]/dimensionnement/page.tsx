import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite, etapesCompletes } from '@/lib/server/opportunites';
import { calculerAirAir, calculerAirEau } from '@/lib/server/dimensionnement';
import { getCrmSettings } from '@/lib/server/settings';
import { Progression } from '@/components/progression';
import { Alertes, Carte, ParametrageRequis } from '@/components/ui';
import { ChoixSysteme } from '@/components/choix-systeme';
import { FormulaireDimensionnement } from '@/components/formulaire-dimensionnement';
import { PiecesAirAir } from '@/components/pieces-air-air';
import { ResultatAirEau } from '@/components/resultat-air-eau';
import { ResultatAirAir } from '@/components/resultat-air-air';
import { lancerDimensionnement } from './actions';

export default async function PageDimensionnement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const settings = await getCrmSettings();

  if (!opportunite.systemType) {
    return (
      <div className="space-y-4">
        <Progression opportuniteId={id} etapeCourante="DIMENSIONNEMENT" etapesCompletes={etapesCompletes(opportunite)} />
        <Carte titre="Quelle solution pour ce logement ?">
          <ChoixSysteme opportuniteId={id} />
        </Carte>
      </div>
    );
  }

  const dernier = opportunite.sizings[0] ?? null;
  const hypotheses = (dernier?.assumptions ?? null) as
    | { indoorSetpointC?: number; baseTempDeciC?: number | null; coefficientMilli?: number | null }
    | null;
  const consigne = hypotheses?.indoorSetpointC ?? settings.indoorSetpointDefaultC;

  // Aperçu en direct : le moteur est rejoué à l'affichage pour montrer l'état
  // courant (paramètres manquants compris) sans créer d'enregistrement.
  const apercu =
    opportunite.systemType === 'AIR_EAU'
      ? await calculerAirEau(opportunite, { indoorSetpointC: consigne })
      : await calculerAirAir(opportunite, { indoorSetpointC: consigne });

  const action = lancerDimensionnement.bind(null, id);

  return (
    <div className="space-y-4">
      <Progression opportuniteId={id} etapeCourante="DIMENSIONNEMENT" etapesCompletes={etapesCompletes(opportunite)} />

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-encre-700">
          {opportunite.systemType === 'AIR_EAU' ? 'Pompe à chaleur Air/Eau' : 'Pompe à chaleur Air/Air'}
        </p>
        <Link href={`/opportunites/${id}/aides`} className="btn btn-discret text-xs">
          Changer de solution
        </Link>
      </div>

      {settings.indoorSetpointDefaultC === null && (
        <ParametrageRequis>
          Aucune température intérieure de consigne par défaut n'est paramétrée. Saisissez-la ci-dessous ; un
          administrateur peut définir une valeur proposée par défaut.
        </ParametrageRequis>
      )}

      {opportunite.systemType === 'AIR_AIR' && (
        <PiecesAirAir
          opportuniteId={id}
          pieces={(opportunite.visit?.rooms ?? []).map((room) => ({
            id: room.id,
            name: room.name,
            areaM2: room.areaCm2Scaled / 100,
            ceilingHeightCm: room.ceilingHeightCm,
            computedPowerW: room.computedPowerW,
            requiredPowerW: room.requiredPowerW,
          }))}
          hauteurParDefaut={opportunite.property.ceilingHeightCm ?? 250}
        />
      )}

      <FormulaireDimensionnement
        action={action}
        consigne={consigne}
        systeme={opportunite.systemType}
        baseTempC={hypotheses?.baseTempDeciC != null ? hypotheses.baseTempDeciC / 10 : null}
        coefficientG={hypotheses?.coefficientMilli != null ? hypotheses.coefficientMilli / 1000 : null}
      />

      {opportunite.systemType === 'AIR_EAU' ? (
        <ResultatAirEau
          resultat={apercu as Awaited<ReturnType<typeof calculerAirEau>>}
          opportuniteId={id}
          sizingId={dernier?.id ?? null}
        />
      ) : (
        <ResultatAirAir resultat={apercu as Awaited<ReturnType<typeof calculerAirAir>>} opportuniteId={id} />
      )}
    </div>
  );
}
