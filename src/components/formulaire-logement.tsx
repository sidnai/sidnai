'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { Carte, Champ, ChoixGroupe } from '@/components/ui';
import { BarreAction } from '@/components/progression';

interface PropertyValues {
  propertyType: string | null;
  primaryResidence: boolean | null;
  livingAreaM2: number | null;
  heatedAreaM2: number | null;
  ceilingHeightCm: number | null;
  constructionYear: number | null;
  insulationLevel: string | null;
  existingHeating: string | null;
  emitterType: string | null;
  targetFlowTempC: number | null;
  domesticHotWater: string | null;
  climateZoneCode: string | null;
}

interface ElectricalValues {
  powerSupply: string | null;
  subscribedPowerKva: number | null;
  pdlPrm: string | null;
  linkyMeter: boolean | null;
  meterSerialNumber: string | null;
  panelObservations: string | null;
}

const ISOLATION = [
  { valeur: 'TRES_BONNE', libelle: 'Très bonne' },
  { valeur: 'BONNE', libelle: 'Bonne' },
  { valeur: 'MOYENNE', libelle: 'Moyenne' },
  { valeur: 'FAIBLE', libelle: 'Faible' },
  { valeur: 'TRES_FAIBLE', libelle: 'Très faible' },
  { valeur: 'INCONNU', libelle: 'Je ne sais pas' },
];

const CHAUFFAGE = [
  { valeur: 'CHAUDIERE_FIOUL', libelle: 'Chaudière fioul' },
  { valeur: 'CHAUDIERE_GAZ', libelle: 'Chaudière gaz' },
  { valeur: 'CHAUDIERE_GPL', libelle: 'Chaudière GPL / propane' },
  { valeur: 'CHAUDIERE_CHARBON', libelle: 'Chaudière charbon' },
  { valeur: 'CHAUDIERE_BOIS', libelle: 'Chaudière bois' },
  { valeur: 'ELECTRIQUE', libelle: 'Électrique' },
  { valeur: 'POMPE_A_CHALEUR', libelle: 'Pompe à chaleur' },
  { valeur: 'AUTRE', libelle: 'Autre' },
  { valeur: 'AUCUN', libelle: 'Aucun' },
];

const EMETTEURS = [
  { valeur: 'RADIATEURS_HAUTE_TEMPERATURE', libelle: 'Radiateurs' },
  { valeur: 'RADIATEURS_BASSE_TEMPERATURE', libelle: 'Radiateurs BT' },
  { valeur: 'PLANCHER_CHAUFFANT', libelle: 'Plancher chauffant' },
  { valeur: 'VENTILO_CONVECTEURS', libelle: 'Ventilo-convecteurs' },
  { valeur: 'MIXTE', libelle: 'Mixte' },
  { valeur: 'AUCUN', libelle: 'Aucun' },
];

const ECS = [
  { valeur: 'BALLON_ELECTRIQUE', libelle: 'Ballon électrique' },
  { valeur: 'PRODUCTION_CHAUDIERE', libelle: 'Par la chaudière' },
  { valeur: 'BALLON_THERMODYNAMIQUE', libelle: 'Ballon thermodynamique' },
  { valeur: 'AUTRE', libelle: 'Autre' },
  { valeur: 'AUCUN', libelle: 'Aucun' },
];

function Bouton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending}>
      {pending ? 'Enregistrement…' : 'Continuer vers les aides'}
    </button>
  );
}

export function FormulaireLogement({
  action,
  property,
  electrical,
  zones,
}: {
  action: (prev: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  property: PropertyValues;
  electrical: ElectricalValues;
  zones: Array<{ code: string; label: string; allowedForAirAir: boolean; allowedForAirWater: boolean }>;
}) {
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});

  return (
    <form action={formAction} className="space-y-4">
      <Carte titre="Le logement">
        <div className="space-y-4">
          <Champ label="Type de logement">
            <ChoixGroupe
              name="propertyType"
              valeurParDefaut={property.propertyType}
              options={[
                { valeur: 'MAISON', libelle: 'Maison' },
                { valeur: 'APPARTEMENT', libelle: 'Appartement' },
              ]}
            />
          </Champ>

          <Champ label="Résidence principale ?">
            <ChoixGroupe
              name="primaryResidence"
              valeurParDefaut={property.primaryResidence === null ? null : String(property.primaryResidence)}
              options={[
                { valeur: 'true', libelle: 'Oui' },
                { valeur: 'false', libelle: 'Non' },
              ]}
            />
          </Champ>

          <div className="grid grid-cols-2 gap-4">
            <Champ label="Surface habitable" hint="en m²">
              <input
                name="livingAreaM2"
                type="number"
                inputMode="numeric"
                min={1}
                max={2000}
                className="champ"
                defaultValue={property.livingAreaM2 ?? ''}
              />
            </Champ>
            <Champ label="Surface chauffée par la PAC" hint="Base du calcul CEE et du dimensionnement.">
              <input
                name="heatedAreaM2"
                type="number"
                inputMode="numeric"
                min={1}
                max={2000}
                className="champ"
                defaultValue={property.heatedAreaM2 ?? ''}
              />
            </Champ>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Champ label="Hauteur sous plafond" hint="en cm (250 = 2,50 m)">
              <input
                name="ceilingHeightCm"
                type="number"
                inputMode="numeric"
                min={150}
                max={600}
                className="champ"
                placeholder="250"
                defaultValue={property.ceilingHeightCm ?? ''}
              />
            </Champ>
            <Champ label="Année de construction">
              <input
                name="constructionYear"
                type="number"
                inputMode="numeric"
                min={1600}
                max={2100}
                className="champ"
                defaultValue={property.constructionYear ?? ''}
              />
            </Champ>
          </div>

          <Champ label="Niveau d'isolation">
            <ChoixGroupe name="insulationLevel" colonnes={3} valeurParDefaut={property.insulationLevel} options={ISOLATION} />
          </Champ>

          {zones.length > 0 && (
            <Champ
              label="Zone climatique"
              hint="Sert au pré-dimensionnement. La note Air/Eau exige une table validée par le référent technique."
            >
              <select name="climateZoneCode" className="champ" defaultValue={property.climateZoneCode ?? ''}>
                <option value="">Non renseignée</option>
                {zones.map((zone) => (
                  <option key={zone.code} value={zone.code}>
                    {zone.label}
                  </option>
                ))}
              </select>
            </Champ>
          )}
        </div>
      </Carte>

      <Carte titre="Chauffage existant">
        <div className="space-y-4">
          <Champ label="Chauffage actuel">
            <ChoixGroupe name="existingHeating" colonnes={2} valeurParDefaut={property.existingHeating} options={CHAUFFAGE} />
          </Champ>
          <Champ label="Émetteurs en place">
            <ChoixGroupe name="emitterType" colonnes={2} valeurParDefaut={property.emitterType} options={EMETTEURS} />
          </Champ>
          <div className="grid grid-cols-2 gap-4">
            <Champ label="Température de départ visée" hint="en °C, si connue">
              <input
                name="targetFlowTempC"
                type="number"
                inputMode="numeric"
                min={20}
                max={80}
                className="champ"
                defaultValue={property.targetFlowTempC ?? ''}
              />
            </Champ>
          </div>
          <Champ label="Eau chaude sanitaire">
            <ChoixGroupe name="domesticHotWater" colonnes={2} valeurParDefaut={property.domesticHotWater} options={ECS} />
          </Champ>
        </div>
      </Carte>

      <Carte titre="Installation électrique">
        <div className="space-y-4">
          <Champ label="Alimentation" hint="Détermine les références disponibles et l'option triphasé.">
            <ChoixGroupe
              name="powerSupply"
              valeurParDefaut={electrical.powerSupply}
              options={[
                { valeur: 'MONOPHASE', libelle: 'Monophasé' },
                { valeur: 'TRIPHASE', libelle: 'Triphasé' },
              ]}
            />
          </Champ>

          <div className="grid grid-cols-2 gap-4">
            <Champ label="Puissance souscrite" hint="en kVA">
              <input
                name="subscribedPowerKva"
                type="number"
                inputMode="numeric"
                min={3}
                max={250}
                className="champ"
                defaultValue={electrical.subscribedPowerKva ?? ''}
              />
            </Champ>
            <Champ label="Compteur Linky ?">
              <ChoixGroupe
                name="linkyMeter"
                valeurParDefaut={electrical.linkyMeter === null ? null : String(electrical.linkyMeter)}
                options={[
                  { valeur: 'true', libelle: 'Oui' },
                  { valeur: 'false', libelle: 'Non' },
                ]}
              />
            </Champ>
          </div>

          <Champ
            label="Numéro de PDL / PRM"
            hint="14 chiffres sur le compteur. S'il n'est pas disponible maintenant, laissez vide : cela ne bloque pas la vente."
          >
            <input
              name="pdlPrm"
              inputMode="numeric"
              maxLength={20}
              className="champ"
              placeholder="14 chiffres"
              defaultValue={electrical.pdlPrm ?? ''}
            />
          </Champ>

          <Champ label="Numéro de série du compteur">
            <input name="meterSerialNumber" className="champ" defaultValue={electrical.meterSerialNumber ?? ''} />
          </Champ>

          <Champ label="Observations sur le tableau électrique">
            <textarea name="panelObservations" rows={3} className="champ" defaultValue={electrical.panelObservations ?? ''} />
          </Champ>
        </div>
      </Carte>

      {state.erreur && (
        <div className="alerte alerte-bloquant" role="alert">
          {state.erreur}
        </div>
      )}

      <BarreAction aide="Tout est enregistré : vous pouvez reprendre plus tard.">
        <Bouton />
      </BarreAction>
    </form>
  );
}
