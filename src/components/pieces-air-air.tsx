'use client';

import { useActionState, useTransition } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { ajouterPiece, supprimerPiece } from '@/app/(app)/opportunites/[id]/dimensionnement/actions';
import { Carte } from '@/components/ui';
import { AIR_AIR_MAX_SPLITS } from '@/lib/engines/sizing-air-air';

interface Piece {
  id: string;
  name: string;
  areaM2: number;
  ceilingHeightCm: number;
  computedPowerW: number | null;
  requiredPowerW: number | null;
}

function BoutonAjout({ desactive }: { desactive: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondaire" disabled={pending || desactive}>
      {pending ? 'Ajout…' : '+ Ajouter'}
    </button>
  );
}

export function PiecesAirAir({
  opportuniteId,
  pieces,
  hauteurParDefaut,
}: {
  opportuniteId: string;
  pieces: Piece[];
  hauteurParDefaut: number;
}) {
  const action = ajouterPiece.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});
  const [, startTransition] = useTransition();

  const maxAtteint = pieces.length >= AIR_AIR_MAX_SPLITS;

  return (
    <Carte titre={`Pièces à climatiser (${pieces.length}/${AIR_AIR_MAX_SPLITS})`}>
      <div className="space-y-2">
        {pieces.map((piece) => (
          <div key={piece.id} className="flex items-center gap-3 rounded-xl border border-encre-100 p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-encre-900">{piece.name}</p>
              <p className="text-xs text-encre-500">
                {piece.areaM2} m² · {(piece.ceilingHeightCm / 100).toFixed(2)} m
                {piece.requiredPowerW !== null && ` · ${piece.requiredPowerW} W retenus`}
              </p>
            </div>
            <button
              type="button"
              aria-label={`Supprimer ${piece.name}`}
              className="btn btn-discret shrink-0 px-3 text-rubis-600"
              onClick={() => startTransition(() => void supprimerPiece(opportuniteId, piece.id))}
            >
              Supprimer
            </button>
          </div>
        ))}

        {pieces.length === 0 && (
          <p className="py-2 text-sm text-encre-500">Aucune pièce pour le moment.</p>
        )}
      </div>

      <form action={formAction} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-[8rem] flex-1">
          <span className="etiquette">Pièce</span>
          <input name="name" required maxLength={60} className="champ" placeholder="Séjour" />
        </label>
        <label className="w-24">
          <span className="etiquette">Surface</span>
          <input name="areaM2" required inputMode="decimal" className="champ" placeholder="m²" />
        </label>
        <label className="w-24">
          <span className="etiquette">Hauteur</span>
          <input
            name="ceilingHeightCm"
            inputMode="numeric"
            className="champ"
            defaultValue={hauteurParDefaut}
            placeholder="cm"
          />
        </label>
        <BoutonAjout desactive={maxAtteint} />
      </form>

      {maxAtteint && (
        <p className="mt-2 text-xs text-ambre-700">
          La V1 couvre 1 à {AIR_AIR_MAX_SPLITS} splits. Au-delà : validation technique requise.
        </p>
      )}
      {state.erreur && (
        <div className="alerte alerte-bloquant mt-2" role="alert">
          {state.erreur}
        </div>
      )}
    </Carte>
  );
}
