import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Carte, Vide } from '@/components/ui';
import { creerVague } from '../actions';
import { CANAL_VAGUE, EnTete, STATUT_VAGUE, SousNavigation, nf } from '../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Vagues d’envoi — CRM Rapide Chauffage' };

export default async function PageVagues() {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');

  const [vagues, totaux] = await Promise.all([
    prisma.vague.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { _count: { select: { zones: true } } } }),
    prisma.zoneProspection.groupBy({
      by: ['vagueId'],
      where: { vagueId: { not: null } },
      _sum: { logements: true },
    }),
  ]);
  const maisons = new Map(totaux.map((t) => [t.vagueId, t._sum.logements ?? 0]));

  return (
    <div className="space-y-5">
      <SousNavigation actif="/prospection/vagues" />
      <EnTete titre="Vagues d’envoi" sousTitre="Un lot de rues distribuées ensemble, suivi jusqu’au bilan." />

      <Carte titre="Nouvelle vague">
        <form action={creerVague} className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="etiquette">Nom *</span>
            <input name="nom" required maxLength={120} className="champ" placeholder="ex. Nord — janvier" />
          </label>
          <label className="block">
            <span className="etiquette">Canal</span>
            <select name="canal" className="champ" defaultValue="BOITAGE">
              <option value="BOITAGE">Boîtage (rue entière)</option>
              <option value="COURRIER">Courrier adressé</option>
            </select>
          </label>
          <label className="block">
            <span className="etiquette">Date prévue</span>
            <input name="prevueLe" type="date" className="champ" />
          </label>
          <label className="block sm:col-span-2">
            <span className="etiquette">Notes</span>
            <textarea name="notes" rows={2} maxLength={2000} className="champ" />
          </label>
          <div>
            <button type="submit" className="btn btn-principal text-sm">
              Créer la vague
            </button>
          </div>
        </form>
      </Carte>

      {vagues.length === 0 ? (
        <Vide titre="Aucune vague" texte="Créez une première vague, puis ajoutez-y des rues depuis la liste des rues." />
      ) : (
        <div className="carte overflow-x-auto p-0">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="text-xs text-encre-500">
              <tr>
                <th className="px-3 py-2">Vague</th>
                <th className="py-2 pr-3">Canal</th>
                <th className="py-2 pr-3">Statut</th>
                <th className="py-2 pr-3 text-right">Rues</th>
                <th className="py-2 pr-3 text-right">Maisons cibles</th>
                <th className="py-2 pr-3">Prévue le</th>
                <th className="py-2 pr-3">Distribuée le</th>
              </tr>
            </thead>
            <tbody>
              {vagues.map((v) => {
                const s = STATUT_VAGUE[v.statut]!;
                return (
                  <tr key={v.id} className="border-t border-encre-100">
                    <td className="px-3 py-2">
                      <Link href={`/prospection/vagues/${v.id}`} className="font-semibold underline">
                        {v.nom}
                      </Link>
                    </td>
                    <td className="py-2 pr-3">{CANAL_VAGUE[v.canal]}</td>
                    <td className="py-2 pr-3">
                      <span className={`badge ${s.badge}`}>{s.libelle}</span>
                    </td>
                    <td className="py-2 pr-3 text-right">{nf(v._count.zones)}</td>
                    <td className="py-2 pr-3 text-right">{nf(maisons.get(v.id) ?? 0)}</td>
                    <td className="py-2 pr-3">{v.prevueLe ? v.prevueLe.toLocaleDateString('fr-FR') : '—'}</td>
                    <td className="py-2 pr-3">{v.distribueeLe ? v.distribueeLe.toLocaleDateString('fr-FR') : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
