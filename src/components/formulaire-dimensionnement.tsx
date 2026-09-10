'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { Carte, Champ } from '@/components/ui';

function Bouton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending}>
      {pending ? 'Calcul en cours…' : 'Lancer le dimensionnement'}
    </button>
  );
}

export function FormulaireDimensionnement({
  action,
  consigne,
  systeme,
  baseTempC,
  coefficientG,
}: {
  action: (prev: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  consigne: number | null;
  systeme: 'AIR_EAU' | 'AIR_AIR';
  /** Dernière température extérieure saisie, en °C. */
  baseTempC?: number | null;
  /** Dernier coefficient G saisi, en W/(m³·K). */
  coefficientG?: number | null;
}) {
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});

  return (
    <form action={formAction}>
      <Carte titre="Paramètres de calcul">
        <div className="space-y-4">
          <Champ
            label="Température intérieure de consigne"
            obligatoire
            hint="En °C. Aucune valeur n'est supposée par l'outil."
          >
            <input
              name="indoorSetpointC"
              type="number"
              inputMode="numeric"
              min={10}
              max={30}
              required
              className="champ"
              defaultValue={consigne ?? ''}
            />
          </Champ>

          {systeme === 'AIR_EAU' && (
            <>
              <Champ
                label="Température extérieure de référence"
                hint="En °C. À renseigner si le référent technique impose une valeur pour ce chantier ; sinon la table validée s'applique."
              >
                <input
                  name="baseTempOverrideC"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  min={-30}
                  max={20}
                  className="champ"
                  placeholder="Issue de la table validée"
                  defaultValue={baseTempC ?? ''}
                />
              </Champ>

              <Champ
                label="Coefficient G"
                hint="En W/(m³·K). Prime sur le coefficient déduit du niveau d'isolation. Laissez vide pour utiliser le barème paramétré."
              >
                <input
                  name="coefficientG"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={0.1}
                  max={10}
                  className="champ"
                  placeholder="ex. 1,10"
                  defaultValue={coefficientG ?? ''}
                />
              </Champ>
            </>
          )}

          {state.erreur && (
            <div className="alerte alerte-bloquant" role="alert">
              {state.erreur}
            </div>
          )}
          {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}

          <Bouton />
        </div>
      </Carte>
    </form>
  );
}
