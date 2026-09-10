'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { proposerDateInstallation } from '@/app/(app)/opportunites/[id]/signature/actions';
import { Carte, Champ } from '@/components/ui';

function Bouton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondaire" disabled={pending}>
      {pending ? 'Enregistrement…' : 'Enregistrer'}
    </button>
  );
}

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

export function FormulaireDateInstallation({
  opportuniteId,
  dateActuelle,
  delaiMin,
  delaiMax,
}: {
  opportuniteId: string;
  dateActuelle: Date | null;
  delaiMin: number;
  delaiMax: number;
}) {
  const action = proposerDateInstallation.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});

  const aujourdhui = new Date();
  const proposition = new Date(aujourdhui);
  proposition.setDate(proposition.getDate() + delaiMin);

  return (
    <form action={formAction}>
      <Carte titre="Date d'installation prévisionnelle">
        <div className="space-y-3">
          <p className="text-sm text-encre-500">
            Projection J+{delaiMin} à J+{delaiMax} lorsque le dossier le permet. Cette date reste PRÉVISIONNELLE tant
            que les conditions administratives et techniques ne sont pas validées : elle ne doit jamais être
            présentée comme garantie.
          </p>

          <Champ label="Date envisagée">
            <input
              name="provisionalInstallDate"
              type="date"
              className="champ"
              min={isoDate(aujourdhui)}
              defaultValue={dateActuelle ? isoDate(dateActuelle) : isoDate(proposition)}
            />
          </Champ>

          {state.erreur && <div className="alerte alerte-bloquant">{state.erreur}</div>}
          {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}

          <Bouton />
        </div>
      </Carte>
    </form>
  );
}
