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
}: {
  action: (prev: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  consigne: number | null;
  systeme: 'AIR_EAU' | 'AIR_AIR';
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
            <Champ
              label="Température extérieure de base"
              hint="Facultatif. À renseigner uniquement si le référent technique impose une valeur pour ce chantier."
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
              />
            </Champ>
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
