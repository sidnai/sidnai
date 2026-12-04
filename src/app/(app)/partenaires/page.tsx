import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Carte, Vide } from '@/components/ui';
import { LIBELLE_TYPE, TYPES_PARTENAIRE, statsParPartenaire } from '@/lib/prospection/partenaires';
import { Message } from './commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Partenaires — CRM Groupe FOURIER' };

export default async function PagePartenaires({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const { message } = await searchParams;

  const [partenaires, groupes] = await Promise.all([
    prisma.partenaire.findMany({ orderBy: [{ actif: 'desc' }, { nom: 'asc' }] }),
    prisma.prospect.groupBy({
      by: ['partenaireId', 'status'],
      where: { partenaireId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  const stats = statsParPartenaire(
    groupes.map((g) => ({ partenaireId: g.partenaireId, status: g.status, nombre: g._count._all })),
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-encre-900">Partenaires et parrainage</h1>
          <p className="text-sm text-encre-500">
            Le partenaire informe ses contacts ; le foyer fait lui-même la démarche via le lien ou le QR code. Aucun
            fichier de contacts n’est reçu.
          </p>
        </div>
        <Link href="/partenaires/nouveau" className="btn btn-principal text-sm">
          Nouveau partenaire
        </Link>
      </header>

      <Message texte={message} />

      {partenaires.length === 0 ? (
        <Vide titre="Aucun partenaire" texte="Créez un premier partenaire ou un code de parrainage pour un client signé." />
      ) : (
        TYPES_PARTENAIRE.map((type) => {
          const liste = partenaires.filter((p) => p.type === type);
          if (liste.length === 0) return null;
          return (
            <Carte key={type} titre={`${LIBELLE_TYPE[type]} (${liste.length})`}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-encre-500">
                      <th className="py-1.5 pr-3 font-semibold">Partenaire</th>
                      <th className="py-1.5 pr-3 font-semibold">Code</th>
                      <th className="py-1.5 pr-3 font-semibold">Convention</th>
                      <th className="py-1.5 pr-3 text-right font-semibold">Demandes</th>
                      <th className="py-1.5 pr-3 text-right font-semibold">Qualifiées</th>
                      <th className="py-1.5 text-right font-semibold">Signées</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liste.map((p) => {
                      const s = stats.get(p.id) ?? { demandes: 0, qualifiees: 0, signees: 0 };
                      return (
                        <tr key={p.id} className="border-t border-encre-100">
                          <td className="py-2 pr-3">
                            <Link href={`/partenaires/${p.id}`} className="font-semibold text-encre-900 hover:underline">
                              {p.nom}
                            </Link>
                            {!p.actif && <span className="badge badge-neutre ml-2">Inactif</span>}
                          </td>
                          <td className="py-2 pr-3 font-mono">{p.code}</td>
                          <td className="py-2 pr-3">
                            {p.conventionSigneeLe ? (
                              <span className="badge badge-succes">Signée le {p.conventionSigneeLe.toLocaleDateString('fr-FR')}</span>
                            ) : (
                              <span className="badge badge-alerte">Non signée</span>
                            )}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{s.demandes}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{s.qualifiees}</td>
                          <td className="py-2 text-right tabular-nums">{s.signees}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Carte>
          );
        })
      )}
      <p className="text-xs text-encre-500">
        « Qualifiées » inclut les demandes signées. Ces chiffres agrégés sont les seules informations communicables au
        partenaire.
      </p>
    </div>
  );
}
