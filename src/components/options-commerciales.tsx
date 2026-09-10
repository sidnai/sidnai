'use client';

import { useTransition } from 'react';
import { basculerOption } from '@/app/(app)/opportunites/[id]/devis-actions';
import { Carte } from '@/components/ui';
import { formatCentsCompact } from '@/lib/money';

interface Option {
  code: string;
  label: string;
  amountCents: number;
  description: string | null;
  selected: boolean;
  autoSuggested: boolean;
  excludedFromProjectTotal: boolean;
}

/**
 * Cases à cocher : le total se recalcule immédiatement côté serveur, ce qui
 * garantit que l'affichage montre toujours le résultat du moteur de pricing
 * et jamais un calcul refait dans le navigateur.
 */
export function OptionsCommerciales({
  opportuniteId,
  options,
  prixDeBase,
  libelleBase,
}: {
  opportuniteId: string;
  options: Option[];
  prixDeBase: number;
  libelleBase: string | null;
}) {
  const [pending, startTransition] = useTransition();

  const projet = options.filter((o) => !o.excludedFromProjectTotal);
  const services = options.filter((o) => o.excludedFromProjectTotal);

  const ligne = (option: Option) => (
    <label key={option.code} className={`option-carte ${pending ? 'opacity-60' : ''}`}>
      <input
        type="checkbox"
        className="h-6 w-6 shrink-0 accent-menthe-600"
        checked={option.selected}
        disabled={pending}
        onChange={() => startTransition(() => void basculerOption(opportuniteId, option.code))}
      />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-encre-900">{option.label}</span>
          {option.autoSuggested && <span className="badge badge-info">Suggérée</span>}
        </span>
        {option.description && <span className="mt-0.5 block text-xs text-encre-500">{option.description}</span>}
      </span>
      <span className="montant shrink-0 text-sm font-black text-encre-900">
        + {formatCentsCompact(option.amountCents)}
      </span>
    </label>
  );

  return (
    <Carte titre="Options">
      {libelleBase && (
        <div className="mb-3 flex items-baseline justify-between gap-3 rounded-xl bg-encre-50 px-4 py-3">
          <span className="text-sm font-semibold text-encre-700">{libelleBase}</span>
          <span className="montant text-sm font-black text-encre-900">{formatCentsCompact(prixDeBase)}</span>
        </div>
      )}

      <div className="space-y-2">{projet.map(ligne)}</div>

      {services.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-encre-500">
            Services — hors prix du projet
          </p>
          <div className="space-y-2">{services.map(ligne)}</div>
        </div>
      )}
    </Carte>
  );
}
