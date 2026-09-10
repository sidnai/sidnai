'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';

function Bouton({ libelle = 'Enregistrer' }: { libelle?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondaire shrink-0 text-sm" disabled={pending}>
      {pending ? '…' : libelle}
    </button>
  );
}

/**
 * Formulaire d'administration en ligne.
 * Chaque modification peut porter un motif : c'est lui qui est journalisé
 * avec l'ancienne et la nouvelle valeur.
 */
export function FormulaireLigne({
  action,
  children,
  libelleBouton,
  avecMotif = true,
}: {
  action: (prev: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  children: React.ReactNode;
  libelleBouton?: string;
  avecMotif?: boolean;
}) {
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});

  return (
    <form action={formAction} className="space-y-2">
      {children}
      <div className="flex flex-wrap items-end gap-2">
        {avecMotif && (
          <label className="min-w-[10rem] flex-1">
            <span className="etiquette">Motif de la modification</span>
            <input name="reason" maxLength={200} className="champ" placeholder="Facultatif, journalisé" />
          </label>
        )}
        <Bouton libelle={libelleBouton} />
      </div>
      {state.erreur && (
        <div className="alerte alerte-bloquant" role="alert">
          {state.erreur}
        </div>
      )}
      {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}
    </form>
  );
}
