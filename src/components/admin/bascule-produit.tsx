'use client';

import { useTransition } from 'react';
import { basculerProduit } from '@/app/(app)/admin/actions';

/** Active ou désactive une référence du catalogue. */
export function BasculeProduit({ id, actif }: { id: string; actif: boolean }) {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(() => void basculerProduit(id, !actif))}
      className={`badge shrink-0 cursor-pointer ${actif ? 'badge-succes' : 'badge-neutre'}`}
    >
      {actif ? 'Actif' : 'Inactif'}
    </button>
  );
}
