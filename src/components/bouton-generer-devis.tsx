'use client';

import { useTransition } from 'react';
import { genererDevis } from '@/app/(app)/opportunites/[id]/devis-actions';

export function BoutonGenererDevis({
  opportuniteId,
  actif,
  dejaEmis,
}: {
  opportuniteId: string;
  actif: boolean;
  dejaEmis: boolean;
}) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="sans-impression sticky bottom-0 -mx-4 border-t border-encre-100 bg-white/95 px-4 py-3 backdrop-blur zone-sure-bas">
      {!actif && (
        <p className="mb-2 text-center text-xs text-rubis-700">
          Un contrôle bloquant empêche l'édition du devis. Corrigez-le pour continuer.
        </p>
      )}
      <button
        type="button"
        className="btn btn-principal btn-large"
        disabled={!actif || pending}
        onClick={() => startTransition(() => void genererDevis(opportuniteId))}
      >
        {pending ? 'Édition…' : dejaEmis ? 'Rééditer le devis' : 'Éditer le devis'}
      </button>
    </div>
  );
}
