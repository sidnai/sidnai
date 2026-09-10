/** Briques d'interface partagées. Volontairement peu nombreuses. */

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { EngineWarning, WarningLevel } from '@/lib/engines/types';

export function Carte({
  children,
  className = '',
  titre,
  action,
}: {
  children: ReactNode;
  className?: string;
  titre?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className={`carte p-4 sm:p-5 ${className}`}>
      {(titre || action) && (
        <header className="mb-4 flex items-start justify-between gap-3">
          {titre && <h2 className="text-base font-bold text-encre-900">{titre}</h2>}
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Champ({
  label,
  hint,
  children,
  obligatoire,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  obligatoire?: boolean;
}) {
  return (
    <label className="block">
      <span className="etiquette">
        {label}
        {obligatoire && <span className="ml-1 text-flamme-600">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-encre-500">{hint}</span>}
    </label>
  );
}

/** Groupe de gros boutons radio — remplace les listes déroulantes courtes. */
export function ChoixGroupe({
  name,
  options,
  valeurParDefaut,
  colonnes = 2,
  obligatoire,
}: {
  name: string;
  options: Array<{ valeur: string; libelle: string }>;
  valeurParDefaut?: string | null;
  colonnes?: 1 | 2 | 3;
  obligatoire?: boolean;
}) {
  const grille = colonnes === 1 ? 'grid-cols-1' : colonnes === 3 ? 'grid-cols-3' : 'grid-cols-2';
  return (
    <div className={`grid gap-2 ${grille}`}>
      {options.map((option) => (
        <label key={option.valeur} className="choix relative text-sm">
          <input
            type="radio"
            name={name}
            value={option.valeur}
            defaultChecked={valeurParDefaut === option.valeur}
            required={obligatoire}
          />
          {option.libelle}
        </label>
      ))}
    </div>
  );
}

const NIVEAU_CLASSE: Record<WarningLevel, string> = {
  INFO: 'alerte-info',
  ATTENTION: 'alerte-attention',
  BLOQUANT: 'alerte-bloquant',
};

const NIVEAU_ICONE: Record<WarningLevel, string> = {
  INFO: 'i',
  ATTENTION: '!',
  BLOQUANT: '✕',
};

export function Alertes({ warnings, titre }: { warnings: readonly EngineWarning[]; titre?: string }) {
  if (warnings.length === 0) return null;
  const ordre: WarningLevel[] = ['BLOQUANT', 'ATTENTION', 'INFO'];
  const triees = [...warnings].sort((a, b) => ordre.indexOf(a.level) - ordre.indexOf(b.level));

  return (
    <div className="space-y-2">
      {titre && <h3 className="text-sm font-bold text-encre-700">{titre}</h3>}
      {triees.map((w, index) => (
        <div key={`${w.code}-${index}`} className={`alerte ${NIVEAU_CLASSE[w.level]}`}>
          <span
            aria-hidden
            className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-black"
          >
            {NIVEAU_ICONE[w.level]}
          </span>
          <span>{w.message}</span>
        </div>
      ))}
    </div>
  );
}

export function Vide({ titre, texte, action }: { titre: string; texte: string; action?: ReactNode }) {
  return (
    <div className="carte-plate flex flex-col items-center gap-3 px-6 py-12 text-center">
      <p className="text-base font-bold text-encre-800">{titre}</p>
      <p className="max-w-sm text-sm text-encre-500">{texte}</p>
      {action}
    </div>
  );
}

export function LigneInfo({ label, valeur }: { label: string; valeur: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-encre-100 py-2.5 last:border-0">
      <span className="text-sm text-encre-500">{label}</span>
      <span className="text-right text-sm font-semibold text-encre-900">{valeur ?? '—'}</span>
    </div>
  );
}

export function BoutonLien({
  href,
  children,
  variante = 'principal',
  className = '',
}: {
  href: string;
  children: ReactNode;
  variante?: 'principal' | 'secondaire' | 'sombre' | 'discret';
  className?: string;
}) {
  return (
    <Link href={href} className={`btn btn-${variante} ${className}`}>
      {children}
    </Link>
  );
}

/** Bandeau « donnée à renseigner » — jamais une valeur inventée à la place. */
export function ParametrageRequis({ children }: { children: ReactNode }) {
  return (
    <div className="alerte alerte-attention">
      <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-black">
        !
      </span>
      <div>
        <p className="font-bold uppercase tracking-wide">Paramétrage / validation requis</p>
        <p className="mt-0.5">{children}</p>
      </div>
    </div>
  );
}
