'use client';

import { useState, useTransition } from 'react';
import { changerStatutOpportunite } from '@/app/(app)/opportunites/actions';
import { STATUTS } from '@/lib/parcours';
import { Carte } from '@/components/ui';

const TRANSITIONS_MANUELLES = [
  'RDV_EN_COURS',
  'DEVIS_ENVOYE',
  'DOSSIER_ADMINISTRATIF',
  'VALIDATION_TECHNIQUE',
  'INSTALLATION_PLANIFIEE',
  'INSTALLE',
  'PERDU',
  'ANNULE',
] as const;

/** Pipeline CRM : chaque changement est historisé avec sa date et son auteur. */
export function GestionStatut({
  opportuniteId,
  statutActuel,
  historique,
}: {
  opportuniteId: string;
  statutActuel: string;
  historique: Array<{ id: string; toStatus: string; createdAt: string; comment: string | null }>;
}) {
  const [pending, startTransition] = useTransition();
  const [commentaire, setCommentaire] = useState('');

  return (
    <Carte titre="Statut du dossier">
      <div className="mb-3 flex flex-wrap gap-1.5">
        {TRANSITIONS_MANUELLES.map((statut) => {
          const meta = STATUTS[statut];
          const actif = statut === statutActuel;
          return (
            <button
              key={statut}
              type="button"
              disabled={pending || actif}
              onClick={() =>
                startTransition(() => void changerStatutOpportunite(opportuniteId, statut, commentaire || undefined))
              }
              className={`rounded-full px-3 py-2 text-xs font-bold transition-colors ${
                actif ? 'bg-encre-900 text-white' : 'border border-encre-100 bg-white text-encre-500 hover:border-encre-300'
              } disabled:opacity-60`}
            >
              {meta?.libelle ?? statut}
            </button>
          );
        })}
      </div>

      <label className="block">
        <span className="etiquette">Commentaire (facultatif)</span>
        <input
          className="champ"
          maxLength={200}
          value={commentaire}
          onChange={(event) => setCommentaire(event.target.value)}
          placeholder="Motif du changement, information utile…"
        />
      </label>

      {historique.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-encre-500">Historique</p>
          <ul className="space-y-1.5">
            {historique.map((entree) => (
              <li key={entree.id} className="flex items-baseline justify-between gap-3 text-xs">
                <span className="text-encre-700">{STATUTS[entree.toStatus]?.libelle ?? entree.toStatus}</span>
                <span className="shrink-0 text-encre-300">
                  {new Date(entree.createdAt).toLocaleString('fr-FR')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Carte>
  );
}
