import Link from 'next/link';

const ONGLETS = [
  { segment: 'visite', libelle: 'Visite et photos' },
  { segment: 'documents', libelle: 'Documents' },
  { segment: 'dossier', libelle: 'Dossier technique' },
] as const;

/** Navigation de la phase postérieure à l'accord commercial. */
export function OngletsApresVente({
  opportuniteId,
  actif,
}: {
  opportuniteId: string;
  actif: (typeof ONGLETS)[number]['segment'];
}) {
  return (
    <nav className="sans-impression defilement-x -mx-4 flex gap-2 px-4 pb-1">
      <Link href={`/opportunites/${opportuniteId}/devis`} className="btn btn-discret shrink-0 text-xs">
        ← Devis
      </Link>
      {ONGLETS.map((onglet) => (
        <Link
          key={onglet.segment}
          href={`/opportunites/${opportuniteId}/${onglet.segment}`}
          aria-current={onglet.segment === actif ? 'page' : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition-colors ${
            onglet.segment === actif ? 'bg-encre-900 text-white' : 'border border-encre-100 bg-white text-encre-500'
          }`}
        >
          {onglet.libelle}
        </Link>
      ))}
    </nav>
  );
}
