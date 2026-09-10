'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { enregistrerPaiement } from '@/app/(app)/opportunites/[id]/devis-actions';
import { Carte, Champ, ChoixGroupe } from '@/components/ui';
import { formatCentsCompact } from '@/lib/money';

function Bouton({ desactive }: { desactive: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondaire" disabled={pending || desactive}>
      {pending ? 'Enregistrement…' : 'Enregistrer'}
    </button>
  );
}

export function FormulairePaiement({
  opportuniteId,
  modeActuel,
  noteActuelle,
  resteAChargeCents,
  plafondEspecesCents,
  desactive,
}: {
  opportuniteId: string;
  modeActuel: string | null;
  noteActuelle: string | null;
  resteAChargeCents: number;
  plafondEspecesCents: number;
  desactive: boolean;
}) {
  const action = enregistrerPaiement.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});
  const especesPossible = resteAChargeCents < plafondEspecesCents;

  return (
    <form action={formAction}>
      <Carte titre="Règlement">
        <div className="space-y-4">
          <Champ label="Mode de règlement">
            <ChoixGroupe
              name="paymentMethod"
              colonnes={3}
              valeurParDefaut={modeActuel}
              options={[
                { valeur: 'VIREMENT', libelle: 'Virement' },
                { valeur: 'CHEQUE', libelle: 'Chèque' },
                { valeur: 'ESPECES', libelle: 'Espèces' },
              ]}
            />
          </Champ>

          {!especesPossible && (
            <p className="text-xs text-ambre-700">
              Espèces uniquement pour un règlement inférieur à {formatCentsCompact(plafondEspecesCents)}. Reste à
              charge actuel : {formatCentsCompact(resteAChargeCents)}.
            </p>
          )}

          <Champ label="Précisions">
            <input name="paymentNote" maxLength={500} className="champ" defaultValue={noteActuelle ?? ''} />
          </Champ>

          {state.erreur && <div className="alerte alerte-bloquant">{state.erreur}</div>}
          {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}

          <Bouton desactive={desactive} />
        </div>
      </Carte>
    </form>
  );
}
