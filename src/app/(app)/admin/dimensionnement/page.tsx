import { prisma } from '@/lib/db';
import { Carte, ParametrageRequis } from '@/components/ui';
import { FormulaireLigne } from '@/components/admin/formulaire-ligne';
import { modifierCoefficient, modifierZoneClimatique } from '../actions';

export const dynamic = 'force-dynamic';

const LIBELLE_ISOLATION: Record<string, string> = {
  TRES_BONNE: 'Très bonne',
  BONNE: 'Bonne',
  MOYENNE: 'Moyenne',
  FAIBLE: 'Faible',
  TRES_FAIBLE: 'Très faible',
  INCONNU: 'Inconnu',
};

export default async function AdminDimensionnement() {
  const [coefficients, zones] = await Promise.all([
    prisma.sizingCoefficient.findMany({
      where: { active: true },
      orderBy: [{ systemType: 'asc' }, { insulationLevel: 'asc' }],
    }),
    prisma.climateBaseTemperature.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
  ]);

  const groupes = [
    { titre: 'Coefficients Air/Eau', systeme: 'AIR_EAU' as const },
    { titre: 'Coefficients Air/Air', systeme: 'AIR_AIR' as const },
  ];

  return (
    <div className="space-y-4">
      <ParametrageRequis>
        Le cahier des charges ne fournit aucun coefficient de déperdition ni aucune table de température de base
        validée. Ces valeurs doivent être renseignées et validées par le référent technique de l'entreprise. Tant
        qu'elles sont vides, le moteur affiche « PARAMÉTRAGE / VALIDATION REQUIS » et ne propose aucune machine :
        il n'invente jamais de valeur par défaut.
      </ParametrageRequis>

      {groupes.map((groupe) => (
        <Carte key={groupe.systeme} titre={groupe.titre}>
          <p className="mb-3 text-xs text-encre-500">
            Coefficient G en W/(m³·K). Déperditions = volume chauffé × G × écart de température.
            {groupe.systeme === 'AIR_EAU' &&
              " Un coefficient non validé bloque l'émission d'une note de dimensionnement opposable."}
          </p>
          <div className="space-y-3">
            {coefficients
              .filter((c) => c.systemType === groupe.systeme)
              .map((coefficient) => (
                <div key={coefficient.id} className="rounded-xl border border-encre-100 p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-encre-900">
                      {LIBELLE_ISOLATION[coefficient.insulationLevel] ?? coefficient.insulationLevel}
                    </span>
                    <span className={`badge ${coefficient.technicallyValidated ? 'badge-succes' : 'badge-alerte'}`}>
                      {coefficient.technicallyValidated ? 'Validé' : coefficient.coefficientMilli === null ? 'À renseigner' : 'Non validé'}
                    </span>
                  </div>
                  <FormulaireLigne action={modifierCoefficient}>
                    <input type="hidden" name="id" value={coefficient.id} />
                    <div className="grid gap-2 sm:grid-cols-[9rem_1fr_auto]">
                      <label>
                        <span className="etiquette">Coefficient G</span>
                        <input
                          name="coefficient"
                          inputMode="decimal"
                          className="champ"
                          placeholder="ex. 1,1"
                          defaultValue={
                            coefficient.coefficientMilli === null ? '' : (coefficient.coefficientMilli / 1000).toString()
                          }
                        />
                      </label>
                      <label>
                        <span className="etiquette">Source / justification</span>
                        <input
                          name="sourceReference"
                          className="champ"
                          defaultValue={coefficient.sourceReference ?? ''}
                        />
                      </label>
                      <label className="flex items-end pb-2">
                        <span className="flex cursor-pointer items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            name="validate"
                            value="true"
                            className="h-5 w-5 accent-menthe-600"
                            defaultChecked={coefficient.technicallyValidated}
                          />
                          Validé techniquement
                        </span>
                      </label>
                    </div>
                  </FormulaireLigne>
                  {coefficient.validatedBy && (
                    <p className="mt-1 text-xs text-encre-500">
                      Validé par {coefficient.validatedBy} le {coefficient.validatedAt?.toLocaleDateString('fr-FR')}.
                    </p>
                  )}
                </div>
              ))}
          </div>
        </Carte>
      ))}

      <Carte titre="Températures extérieures de base">
        <p className="mb-3 text-xs text-encre-500">
          Une zone n'est utilisable pour une note Air/Eau opposable que si elle est marquée « autorisée Air/Eau » ET
          validée techniquement. Les valeurs simplifiées H1/H2/H3 issues d'un guide commercial ne constituent pas une
          Tbase réglementaire.
        </p>
        <div className="space-y-3">
          {zones.map((zone) => (
            <div key={zone.id} className="rounded-xl border border-encre-100 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-encre-900">{zone.label}</span>
                <span className="font-mono text-xs text-encre-500">{zone.code}</span>
                {zone.allowedForAirWater && <span className="badge badge-info">Air/Eau</span>}
                {zone.allowedForAirAir && <span className="badge badge-neutre">Air/Air</span>}
                <span className={`badge ${zone.technicallyValidated ? 'badge-succes' : 'badge-alerte'}`}>
                  {zone.technicallyValidated ? 'Validée' : 'Non validée'}
                </span>
              </div>
              <FormulaireLigne action={modifierZoneClimatique}>
                <input type="hidden" name="id" value={zone.id} />
                <div className="grid gap-2 sm:grid-cols-[8rem_1fr_auto]">
                  <label>
                    <span className="etiquette">Tbase (°C)</span>
                    <input
                      name="baseTemp"
                      inputMode="decimal"
                      className="champ"
                      placeholder="ex. -7"
                      defaultValue={zone.baseTempDeciC === null ? '' : (zone.baseTempDeciC / 10).toString()}
                    />
                  </label>
                  <label>
                    <span className="etiquette">Départements couverts</span>
                    <input
                      name="departments"
                      className="champ"
                      placeholder="69, 01, 38…"
                      defaultValue={zone.departments.join(', ')}
                    />
                  </label>
                  <label className="flex items-end pb-2">
                    <span className="flex cursor-pointer items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        name="validate"
                        value="true"
                        className="h-5 w-5 accent-menthe-600"
                        defaultChecked={zone.technicallyValidated}
                      />
                      Validée
                    </span>
                  </label>
                </div>
                <label className="block">
                  <span className="etiquette">Source / justification</span>
                  <input name="sourceReference" className="champ" defaultValue={zone.sourceReference ?? ''} />
                </label>
              </FormulaireLigne>
            </div>
          ))}
        </div>
      </Carte>
    </div>
  );
}
