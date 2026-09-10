import { prisma } from '@/lib/db';
import { Carte, Vide } from '@/components/ui';

export const dynamic = 'force-dynamic';

/** Journal d'audit : toute modification sensible y figure. */
export default async function AdminJournal() {
  const entrees = await prisma.auditLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: { user: { select: { firstName: true, lastName: true, email: true } } },
  });

  if (entrees.length === 0) {
    return <Vide titre="Journal vide" texte="Aucune action enregistrée pour le moment." />;
  }

  return (
    <Carte titre={`${entrees.length} dernières actions`}>
      <ul className="space-y-2">
        {entrees.map((entree) => (
          <li key={entree.id} className="border-b border-encre-100 pb-2 last:border-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-encre-900">{entree.action.replace(/_/g, ' ')}</span>
              <span className="text-xs text-encre-500">{entree.createdAt.toLocaleString('fr-FR')}</span>
            </div>
            <p className="text-xs text-encre-500">
              {entree.user ? `${entree.user.firstName} ${entree.user.lastName}` : 'Système'} · {entree.entity}
              {entree.entityId ? ` (${entree.entityId.slice(0, 8)}…)` : ''}
            </p>
            {entree.reason && <p className="text-xs italic text-encre-500">Motif : {entree.reason}</p>}
            {(entree.before || entree.after) && (
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-encre-500">Voir les valeurs</summary>
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  {entree.before != null && (
                    <pre className="overflow-x-auto rounded-lg bg-rubis-50 p-2 text-[10px] text-rubis-700">
                      {JSON.stringify(entree.before, null, 1)}
                    </pre>
                  )}
                  {entree.after != null && (
                    <pre className="overflow-x-auto rounded-lg bg-menthe-50 p-2 text-[10px] text-menthe-700">
                      {JSON.stringify(entree.after, null, 1)}
                    </pre>
                  )}
                </div>
              </details>
            )}
          </li>
        ))}
      </ul>
    </Carte>
  );
}
