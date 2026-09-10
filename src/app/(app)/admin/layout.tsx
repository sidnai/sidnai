import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';

const SECTIONS = [
  { segment: '', libelle: 'Vue d’ensemble' },
  { segment: 'tarifs', libelle: 'Tarifs et remise' },
  { segment: 'aides', libelle: 'Barèmes d’aides' },
  { segment: 'dimensionnement', libelle: 'Dimensionnement' },
  { segment: 'produits', libelle: 'Catalogue produits' },
  { segment: 'textes', libelle: 'Textes' },
  { segment: 'parametres', libelle: 'Paramètres' },
  { segment: 'journal', libelle: 'Journal' },
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Le commercial n'a aucun besoin d'accéder à ces écrans pour vendre.
  if (!can(user.role, 'admin:settings')) redirect('/');

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-encre-900">Administration</h1>
        <p className="mt-0.5 text-sm text-encre-500">
          Tarifs, barèmes, produits et textes se modifient ici, sans développement. Chaque changement est historisé.
        </p>
      </div>

      <nav className="defilement-x -mx-4 flex gap-2 px-4 pb-1">
        {SECTIONS.map((section) => (
          <Link
            key={section.segment}
            href={`/admin/${section.segment}`}
            className="shrink-0 rounded-full border border-encre-100 bg-white px-4 py-2 text-xs font-bold text-encre-700 hover:border-encre-300"
          >
            {section.libelle}
          </Link>
        ))}
      </nav>

      {children}
    </div>
  );
}
