'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { envoyerDevisSigne } from '@/app/(app)/opportunites/[id]/signature/actions';

function Bouton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-secondaire" disabled={pending}>
      {pending ? 'Envoi…' : 'Envoyer le devis signé au client'}
    </button>
  );
}

export function EnvoiDevis({
  opportuniteId,
  destinataire,
  messagerieConfiguree,
}: {
  opportuniteId: string;
  destinataire: string | null;
  messagerieConfiguree: boolean;
}) {
  const action = envoyerDevisSigne.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});

  return (
    <form action={formAction} className="space-y-2">
      {!messagerieConfiguree && (
        <p className="text-xs text-ambre-700">
          La messagerie n'est pas configurée sur cette installation : transmettez le PDF au client depuis le lien
          ci-dessus.
        </p>
      )}
      {destinataire && <p className="text-xs text-encre-500">Destinataire : {destinataire}</p>}
      <Bouton />
      {state.erreur && <div className="alerte alerte-attention">{state.erreur}</div>}
      {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}
    </form>
  );
}
