'use client';

import { useState, useTransition } from 'react';
import { choisirProduits, choisirTarifMonoSplit } from '@/app/(app)/opportunites/[id]/devis-actions';
import { Carte } from '@/components/ui';
import { formatCentsCompact } from '@/lib/money';

interface Produit {
  id: string;
  family: string;
  brand: string;
  range: string;
  model: string;
  commercialRef: string;
  articleCode: string | null;
  heatingPowerW: number | null;
  powerSupply: string | null;
  recommande: boolean;
}

interface TarifMonoSplit {
  code: string;
  label: string;
  amountCents: number;
  articleCode: string | null;
  description: string | null;
}

const FAMILLE_LIBELLE: Record<string, string> = {
  PAC_AIR_EAU_GROUPE_EXTERIEUR: 'Groupe extérieur',
  PAC_AIR_EAU_UNITE_INTERIEURE: 'Module intérieur',
  PAC_AIR_AIR_MONOSPLIT: 'Mono-split',
  PAC_AIR_AIR_GROUPE_EXTERIEUR: 'Groupe extérieur multi-split',
  PAC_AIR_AIR_UNITE_INTERIEURE: 'Unité intérieure',
};

export function SelectionMateriel({
  opportuniteId,
  systeme,
  catalogue,
  selection,
  tarifsMonoSplit,
  tarifMonoSplitChoisi,
}: {
  opportuniteId: string;
  systeme: 'AIR_EAU' | 'AIR_AIR';
  catalogue: Produit[];
  selection: string[];
  tarifsMonoSplit: TarifMonoSplit[];
  tarifMonoSplitChoisi: string | null;
}) {
  const [choisis, setChoisis] = useState<string[]>(selection);
  const [pending, startTransition] = useTransition();

  const basculer = (id: string) => {
    const suivant = choisis.includes(id) ? choisis.filter((x) => x !== id) : [...choisis, id];
    setChoisis(suivant);
    startTransition(() => void choisirProduits(opportuniteId, suivant));
  };

  const familles = [...new Set(catalogue.map((p) => p.family))];

  return (
    <div className="space-y-4">
      {tarifsMonoSplit.length > 0 && (
        <Carte titre="Tarif mono-split">
          <p className="mb-3 text-sm text-encre-500">
            Deux puissances sont tarifées en V1. Les autres puissances du catalogue ne peuvent pas être chiffrées
            automatiquement.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {tarifsMonoSplit.map((tarif) => (
              <button
                key={tarif.code}
                type="button"
                disabled={pending}
                onClick={() => startTransition(() => void choisirTarifMonoSplit(opportuniteId, tarif.code))}
                className={`rounded-xl border-2 p-4 text-left transition-colors ${
                  tarifMonoSplitChoisi === tarif.code
                    ? 'border-flamme-600 bg-flamme-50'
                    : 'border-encre-100 bg-white hover:border-encre-300'
                }`}
              >
                <p className="text-sm font-bold text-encre-900">{tarif.label}</p>
                <p className="montant mt-1 text-lg font-black text-encre-900">
                  {formatCentsCompact(tarif.amountCents)}
                </p>
                {tarif.description && <p className="mt-1 text-xs text-ambre-700">{tarif.description}</p>}
              </button>
            ))}
          </div>
        </Carte>
      )}

      <Carte titre="Matériel retenu">
        <p className="mb-3 text-sm text-encre-500">
          La proposition vient du dimensionnement. Vous pouvez la modifier : le devis reprendra la référence exacte
          du catalogue.
        </p>

        <div className="space-y-5">
          {familles.map((famille) => (
            <div key={famille}>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-encre-500">
                {FAMILLE_LIBELLE[famille] ?? famille}
              </p>
              <div className="space-y-2">
                {catalogue
                  .filter((p) => p.family === famille)
                  .map((produit) => {
                    const actif = choisis.includes(produit.id);
                    return (
                      <button
                        key={produit.id}
                        type="button"
                        disabled={pending}
                        onClick={() => basculer(produit.id)}
                        className={`flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition-colors ${
                          actif ? 'border-menthe-600 bg-menthe-50' : 'border-encre-100 bg-white hover:border-encre-300'
                        }`}
                      >
                        <span
                          aria-hidden
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-xs font-black ${
                            actif ? 'border-menthe-600 bg-menthe-600 text-white' : 'border-encre-300 text-transparent'
                          }`}
                        >
                          ✓
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-encre-900">{produit.commercialRef}</span>
                            {produit.recommande && <span className="badge badge-info">Recommandé</span>}
                          </span>
                          <span className="mt-0.5 block text-xs text-encre-500">
                            {produit.brand} {produit.range}
                            {produit.heatingPowerW ? ` · ${produit.heatingPowerW / 1000} kW` : ''}
                            {produit.powerSupply === 'TRIPHASE'
                              ? ' · Triphasé'
                              : produit.powerSupply === 'MONOPHASE'
                                ? ' · Monophasé'
                                : ''}
                            {produit.articleCode ? ` · ${produit.articleCode}` : ''}
                          </span>
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>

        {systeme === 'AIR_AIR' && catalogue.every((p) => p.family !== 'PAC_AIR_AIR_UNITE_INTERIEURE') && (
          <div className="alerte alerte-attention mt-4">
            <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-black">!</span>
            <span>
              Aucune unité intérieure multi-split n'est renseignée au catalogue. PARAMÉTRAGE / VALIDATION REQUIS avant
              de chiffrer une configuration 2 à 5 splits.
            </span>
          </div>
        )}
      </Carte>
    </div>
  );
}
