'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { choisirSysteme } from '@/app/(app)/opportunites/actions';

export function ChoixSysteme({
  opportuniteId,
  valeur,
}: {
  opportuniteId: string;
  valeur?: 'AIR_EAU' | 'AIR_AIR' | null;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const choisir = (systeme: 'AIR_EAU' | 'AIR_AIR') => {
    startTransition(async () => {
      await choisirSysteme(opportuniteId, systeme);
      router.push(`/opportunites/${opportuniteId}/dimensionnement`);
    });
  };

  const carte = (systeme: 'AIR_EAU' | 'AIR_AIR', titre: string, sous: string) => (
    <button
      type="button"
      onClick={() => choisir(systeme)}
      disabled={pending}
      className={`flex w-full flex-col items-start gap-1 rounded-xl border-2 p-4 text-left transition-colors ${
        valeur === systeme
          ? 'border-flamme-600 bg-flamme-50'
          : 'border-encre-100 bg-white hover:border-encre-300'
      } disabled:opacity-50`}
    >
      <span className="text-base font-bold text-encre-900">{titre}</span>
      <span className="text-xs text-encre-500">{sous}</span>
    </button>
  );

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {carte('AIR_EAU', 'Pompe à chaleur Air/Eau', 'Chauffage central et eau chaude — Bosch Compress 3800i AW')}
      {carte('AIR_AIR', 'Pompe à chaleur Air/Air', 'Chauffage et rafraîchissement pièce par pièce — Bosch Climate')}
    </div>
  );
}
