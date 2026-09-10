import Link from 'next/link';
import { getSessionUser } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { opportunityScope } from '@/lib/auth/rbac';
import { getCrmSettings } from '@/lib/server/settings';
import { STATUTS } from '@/lib/parcours';
import { formatCentsCompact } from '@/lib/money';
import { Vide } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Tableau() {
  const user = (await getSessionUser())!;
  const settings = await getCrmSettings();
  const scope = opportunityScope(user.role, user.id, settings.enforceOwnerScope);

  const opportunites = await prisma.opportunity.findMany({
    where: scope,
    orderBy: { updatedAt: 'desc' },
    take: 50,
    include: {
      customer: true,
      property: true,
      quotes: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      },
    },
  });

  const enCours = opportunites.filter((o) => !['SIGNE', 'INSTALLE', 'PERDU', 'ANNULE'].includes(o.status));
  const signes = opportunites.filter((o) => ['SIGNE', 'DOSSIER_ADMINISTRATIF', 'VALIDATION_TECHNIQUE', 'INSTALLATION_PLANIFIEE', 'INSTALLE'].includes(o.status));

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-encre-900">Bonjour {user.firstName}</h1>
          <p className="mt-0.5 text-sm text-encre-500">
            {enCours.length} rendez-vous en cours · {signes.length} dossier{signes.length > 1 ? 's' : ''} signé
            {signes.length > 1 ? 's' : ''}
          </p>
        </div>
      </div>

      <Link href="/opportunites/nouveau" className="btn btn-principal btn-large">
        + Nouveau rendez-vous
      </Link>

      {opportunites.length === 0 ? (
        <Vide
          titre="Aucun dossier pour le moment"
          texte="Créez votre premier rendez-vous : le client, le logement, puis le reste à charge en quelques écrans."
        />
      ) : (
        <div className="space-y-2">
          {opportunites.map((opportunite) => {
            const version = opportunite.quotes[0]?.versions[0];
            const statut = STATUTS[opportunite.status] ?? { libelle: opportunite.status, badge: 'badge-neutre' };
            return (
              <Link
                key={opportunite.id}
                href={`/opportunites/${opportunite.id}`}
                className="carte flex items-center gap-3 p-4 transition-shadow hover:shadow-lg"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-bold text-encre-900">
                      {opportunite.customer.firstName} {opportunite.customer.lastName}
                    </p>
                    <span className={`badge ${statut.badge}`}>{statut.libelle}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-encre-500">
                    {opportunite.property.postalCode} {opportunite.property.city} · {opportunite.reference}
                  </p>
                </div>
                {version && (
                  <div className="shrink-0 text-right">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-encre-300">Reste à charge</p>
                    <p className="montant text-base font-black text-encre-900">
                      {formatCentsCompact(version.remainingCostCents)}
                    </p>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
