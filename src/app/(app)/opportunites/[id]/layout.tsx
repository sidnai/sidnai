import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { chargerOpportunite } from '@/lib/server/opportunites';
import { STATUTS } from '@/lib/parcours';

export default async function OpportuniteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = (await getSessionUser())!;
  const opportunite = await chargerOpportunite(id, user);
  const statut = STATUTS[opportunite.status] ?? { libelle: opportunite.status, badge: 'badge-neutre' };

  return (
    <div>
      <div className="sans-impression mb-4 flex items-center gap-3">
        <Link href="/" className="btn btn-discret shrink-0 px-2" aria-label="Retour à la liste">
          ←
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-base font-bold text-encre-900">
              {opportunite.customer.firstName} {opportunite.customer.lastName}
            </h1>
            <span className={`badge ${statut.badge}`}>{statut.libelle}</span>
          </div>
          <p className="truncate text-xs text-encre-500">
            {opportunite.reference} · {opportunite.property.postalCode} {opportunite.property.city}
          </p>
        </div>
      </div>
      {children}
    </div>
  );
}
