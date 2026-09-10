import { prisma } from '@/lib/db';
import { Carte } from '@/components/ui';
import { FormulaireLigne } from '@/components/admin/formulaire-ligne';
import { BasculeProduit } from '@/components/admin/bascule-produit';
import { ajouterPointPerformance } from '../actions';

export const dynamic = 'force-dynamic';

const FAMILLES: Array<{ code: string; libelle: string }> = [
  { code: 'PAC_AIR_EAU_GROUPE_EXTERIEUR', libelle: 'Air/Eau — groupes extérieurs' },
  { code: 'PAC_AIR_EAU_UNITE_INTERIEURE', libelle: 'Air/Eau — modules intérieurs' },
  { code: 'PAC_AIR_AIR_MONOSPLIT', libelle: 'Air/Air — mono-splits Climate 3000i' },
  { code: 'PAC_AIR_AIR_GROUPE_EXTERIEUR', libelle: 'Air/Air — groupes Climate 5000 M' },
  { code: 'PAC_AIR_AIR_UNITE_INTERIEURE', libelle: 'Air/Air — unités intérieures' },
];

export default async function AdminProduits() {
  const produits = await prisma.product.findMany({
    include: { performancePoints: { orderBy: [{ outdoorTempDeciC: 'asc' }, { flowTempC: 'asc' }] } },
    orderBy: [{ family: 'asc' }, { heatingPowerW: 'asc' }],
  });

  return (
    <div className="space-y-4">
      <div className="alerte alerte-info">
        Les caractéristiques techniques figurant sur les devis proviennent exclusivement de cette base. Aucune
        caractéristique n'est générée à la volée : chaque valeur porte sa source documentaire.
      </div>

      {FAMILLES.map((famille) => {
        const liste = produits.filter((p) => p.family === famille.code);
        if (liste.length === 0) {
          return (
            <Carte key={famille.code} titre={famille.libelle}>
              <p className="text-sm text-ambre-700">
                Aucune référence enregistrée. PARAMÉTRAGE / VALIDATION REQUIS avant de pouvoir chiffrer une
                configuration qui en dépend.
              </p>
            </Carte>
          );
        }

        return (
          <Carte key={famille.code} titre={`${famille.libelle} (${liste.length})`}>
            <div className="space-y-3">
              {liste.map((produit) => (
                <div key={produit.id} className="rounded-xl border border-encre-100 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-encre-900">{produit.commercialRef}</p>
                      <p className="mt-0.5 text-xs text-encre-500">
                        {produit.brand} {produit.range}
                        {produit.heatingPowerW ? ` · ${produit.heatingPowerW / 1000} kW chaud` : ''}
                        {produit.coolingPowerW ? ` · ${produit.coolingPowerW / 1000} kW froid` : ''}
                        {produit.powerSupply === 'TRIPHASE' ? ' · Triphasé' : produit.powerSupply === 'MONOPHASE' ? ' · Monophasé' : ''}
                        {produit.maxIndoorUnits ? ` · ${produit.maxIndoorUnits} UI max` : ''}
                      </p>
                      {produit.articleCode && (
                        <p className="font-mono text-xs text-encre-300">{produit.articleCode}</p>
                      )}
                      {produit.sourceDocument && (
                        <p className="mt-1 text-xs text-encre-500">
                          Source : {produit.sourceDocument}
                          {produit.sourceVersion ? ` (${produit.sourceVersion})` : ''}
                        </p>
                      )}
                      {produit.notes && <p className="mt-1 text-xs text-ambre-700">{produit.notes}</p>}
                    </div>
                    <BasculeProduit id={produit.id} actif={produit.active} />
                  </div>

                  {famille.code === 'PAC_AIR_EAU_GROUPE_EXTERIEUR' && (
                    <div className="mt-3 rounded-lg bg-encre-50 p-3">
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-encre-500">
                        Puissance disponible aux conditions
                      </p>
                      {produit.performancePoints.length === 0 ? (
                        <p className="mb-2 text-xs text-ambre-700">
                          Aucun point de performance. Le dimensionnement comparera à la puissance nominale et
                          affichera « VALIDATION TECHNIQUE REQUISE ».
                        </p>
                      ) : (
                        <ul className="mb-2 space-y-1">
                          {produit.performancePoints.map((point) => (
                            <li key={point.id} className="text-xs text-encre-700">
                              {(point.outdoorTempDeciC / 10).toFixed(1)} °C extérieur · départ {point.flowTempC} °C →{' '}
                              <span className="font-bold">{point.availablePowerW} W</span>
                              {point.sourceDocument && (
                                <span className="text-encre-300"> · {point.sourceDocument}</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      <FormulaireLigne action={ajouterPointPerformance} avecMotif={false} libelleBouton="Ajouter">
                        <input type="hidden" name="productId" value={produit.id} />
                        <div className="grid gap-2 sm:grid-cols-4">
                          <label>
                            <span className="etiquette">T° extérieure</span>
                            <input name="outdoorTempC" inputMode="decimal" className="champ" placeholder="-7" />
                          </label>
                          <label>
                            <span className="etiquette">T° de départ</span>
                            <input name="flowTempC" inputMode="numeric" className="champ" placeholder="45" />
                          </label>
                          <label>
                            <span className="etiquette">Puissance (W)</span>
                            <input name="availablePowerW" inputMode="numeric" className="champ" placeholder="9200" />
                          </label>
                          <label>
                            <span className="etiquette">Source</span>
                            <input name="sourceDocument" className="champ" placeholder="Brochure Bosch p. 12" />
                          </label>
                        </div>
                      </FormulaireLigne>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Carte>
        );
      })}
    </div>
  );
}
