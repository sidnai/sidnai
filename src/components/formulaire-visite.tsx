'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { enregistrerVisite } from '@/app/(app)/opportunites/[id]/visite/actions';
import { Carte, Champ, ChoixGroupe } from '@/components/ui';

const SUPPORTS = [
  { valeur: 'DALLE_EXISTANTE', libelle: 'Dalle existante' },
  { valeur: 'DALLE_A_CREER', libelle: 'Dalle à créer' },
  { valeur: 'EQUERRES_MURALES', libelle: 'Équerres murales' },
  { valeur: 'SUPPORTS_AU_SOL', libelle: 'Supports au sol' },
  { valeur: 'AUTRE', libelle: 'Autre' },
];

function Bouton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending}>
      {pending ? 'Enregistrement…' : 'Enregistrer la visite'}
    </button>
  );
}

export function FormulaireVisite({
  opportuniteId,
  valeurs,
}: {
  opportuniteId: string;
  valeurs: {
    outdoorUnitLocation: string | null;
    outdoorUnitSupport: string | null;
    outdoorUnitSupportNote: string | null;
    accessConstraints: string | null;
    pipeRoutingNotes: string | null;
    comments: string | null;
  };
}) {
  const action = enregistrerVisite.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});

  return (
    <form action={formAction} className="space-y-4">
      <Carte titre="Groupe extérieur">
        <div className="space-y-4">
          <Champ label="Emplacement prévu">
            <input
              name="outdoorUnitLocation"
              className="champ"
              placeholder="Pignon nord, à 2 m du tableau"
              defaultValue={valeurs.outdoorUnitLocation ?? ''}
            />
          </Champ>

          <Champ label="Support du groupe extérieur">
            <ChoixGroupe
              name="outdoorUnitSupport"
              colonnes={2}
              valeurParDefaut={valeurs.outdoorUnitSupport}
              options={SUPPORTS}
            />
          </Champ>

          <Champ label="Précisions sur le support">
            <input
              name="outdoorUnitSupportNote"
              className="champ"
              placeholder="Dimensions, plots, « chiens », etc."
              defaultValue={valeurs.outdoorUnitSupportNote ?? ''}
            />
          </Champ>

          <Champ label="Contraintes d'accès au chantier">
            <textarea
              name="accessConstraints"
              rows={2}
              className="champ"
              defaultValue={valeurs.accessConstraints ?? ''}
            />
          </Champ>
        </div>
      </Carte>

      <Carte titre="Réseaux et contraintes">
        <div className="space-y-4">
          <Champ label="Passage des liaisons">
            <textarea name="pipeRoutingNotes" rows={2} className="champ" defaultValue={valeurs.pipeRoutingNotes ?? ''} />
          </Champ>
          <Champ label="Commentaires du commercial">
            <textarea name="comments" rows={4} className="champ" defaultValue={valeurs.comments ?? ''} />
          </Champ>
        </div>
      </Carte>

      {state.erreur && <div className="alerte alerte-bloquant">{state.erreur}</div>}
      {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}

      <Bouton />
    </form>
  );
}
