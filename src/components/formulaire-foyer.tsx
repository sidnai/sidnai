'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { Carte, Champ, ChoixGroupe } from '@/components/ui';

function Bouton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending}>
      {pending ? 'Calcul…' : 'Calculer les aides'}
    </button>
  );
}

export function FormulaireFoyer({
  action,
  valeurs,
  departement,
  zoneDeduite,
}: {
  action: (prev: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  valeurs: { peopleCount: number | null; taxableIncomeCents: number | null; ileDeFrance: boolean };
  departement: string;
  zoneDeduite: boolean;
}) {
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});

  return (
    <form action={formAction}>
      <Carte titre="Le foyer">
        <p className="mb-4 text-sm text-encre-500">
          Deux informations suffisent pour connaître le montant des aides.
        </p>

        <div className="space-y-4">
          <Champ label="Nombre de personnes composant le ménage" obligatoire>
            <ChoixGroupe
              name="peopleCount"
              colonnes={3}
              obligatoire
              valeurParDefaut={valeurs.peopleCount ? String(valeurs.peopleCount) : null}
              options={[1, 2, 3, 4, 5, 6].map((n) => ({
                valeur: String(n),
                libelle: n === 6 ? '6 et +' : String(n),
              }))}
            />
          </Champ>

          <Champ
            label="Revenu fiscal de référence"
            obligatoire
            hint="Somme des RFR du foyer, figurant sur l'avis d'imposition. L'avis n'est pas nécessaire maintenant."
          >
            <div className="relative">
              <input
                name="taxableIncomeEuros"
                type="text"
                inputMode="decimal"
                required
                className="champ pr-10 text-lg font-semibold"
                placeholder="0"
                defaultValue={
                  valeurs.taxableIncomeCents !== null ? String(Math.round(valeurs.taxableIncomeCents / 100)) : ''
                }
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-encre-500">€</span>
            </div>
          </Champ>

          <Champ
            label="Localisation"
            hint={`Déduite du département ${departement} : ${zoneDeduite ? 'Île-de-France' : 'hors Île-de-France'}. Modifiable si nécessaire.`}
          >
            <ChoixGroupe
              name="ileDeFrance"
              valeurParDefaut={String(valeurs.ileDeFrance)}
              options={[
                { valeur: 'true', libelle: 'Île-de-France' },
                { valeur: 'false', libelle: 'Hors Île-de-France' },
              ]}
            />
          </Champ>

          {state.erreur && (
            <div className="alerte alerte-bloquant" role="alert">
              {state.erreur}
            </div>
          )}

          <Bouton />
        </div>
      </Carte>
    </form>
  );
}
