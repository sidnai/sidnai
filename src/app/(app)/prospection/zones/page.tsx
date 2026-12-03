import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Vide } from '@/components/ui';
import { actionGroupeeZones, ajouterPremieresRues } from '../actions';
import { CaseToutCocher } from '../case-tout-cocher';
import { EnTete, STATUT_ZONE, SousNavigation, lireFiltres, nf, requeteFiltres, whereZones } from '../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Rues ciblées — CRM Rapide Chauffage' };

const PAR_PAGE = 50;

export default async function PageZones({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const params = await searchParams;
  const filtres = lireFiltres(params);
  const pageDemandee = Number.parseInt(String(params.page ?? '1'), 10);
  const page = Number.isFinite(pageDemandee) && pageDemandee > 0 ? pageDemandee : 1;
  const message = typeof params.message === 'string' ? params.message : null;
  const where = whereZones(filtres);

  const [total, zones, departements, vagues] = await Promise.all([
    prisma.zoneProspection.count({ where }),
    prisma.zoneProspection.findMany({
      where,
      orderBy: [{ potentiel: 'desc' }, { codeZone: 'asc' }],
      skip: (page - 1) * PAR_PAGE,
      take: PAR_PAGE,
      include: { vague: { select: { id: true, nom: true } } },
    }),
    prisma.zoneProspection.groupBy({ by: ['departement'], orderBy: { departement: 'asc' } }),
    prisma.vague.findMany({
      where: { statut: { in: ['BROUILLON', 'VALIDEE'] } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, nom: true },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
  const retour = `/prospection/zones${requeteFiltres(filtres, page > 1 ? { page: String(page) } : {})}`;

  const selectVague = (
    <select name="vagueId" className="champ w-auto" defaultValue={vagues[0]?.id ?? ''}>
      {vagues.length === 0 && <option value="">Aucune vague ouverte</option>}
      {vagues.map((v) => (
        <option key={v.id} value={v.id}>
          {v.nom}
        </option>
      ))}
    </select>
  );

  return (
    <div className="space-y-5">
      <SousNavigation actif="/prospection/zones" />
      <EnTete titre="Rues ciblées" sousTitre={`${nf(total)} rue(s) pour ce filtre · triées par potentiel décroissant`} />

      {message && <div className="alerte alerte-info">{message}</div>}

      <form method="get" className="carte grid grid-cols-2 gap-3 p-4 sm:grid-cols-5 sm:items-end">
        <label className="block">
          <span className="etiquette">Département</span>
          <select name="departement" defaultValue={filtres.departement} className="champ">
            <option value="">Tous</option>
            {departements.map((d) => (
              <option key={d.departement} value={d.departement}>
                {d.departement}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiquette">Statut</span>
          <select name="statut" defaultValue={filtres.statut} className="champ">
            <option value="">Tous</option>
            {Object.entries(STATUT_ZONE).map(([v, s]) => (
              <option key={v} value={v}>
                {s.libelle}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 block sm:col-span-1">
          <span className="etiquette">Commune, rue ou CP</span>
          <input name="q" defaultValue={filtres.q} className="champ" placeholder="ex. Lourches" />
        </label>
        <label className="block">
          <span className="etiquette">Score minimum</span>
          <input
            name="scoreMin"
            type="number"
            step="0.1"
            min="0"
            max="100"
            defaultValue={filtres.scoreMin ?? ''}
            className="champ"
          />
        </label>
        <div className="flex gap-2">
          <button type="submit" className="btn btn-principal text-sm">
            Filtrer
          </button>
          <Link href="/prospection/zones" className="btn btn-discret text-sm">
            Effacer
          </Link>
        </div>
      </form>

      <form action={ajouterPremieresRues} className="carte flex flex-wrap items-end gap-2 p-4">
        <input type="hidden" name="retour" value={retour} />
        <input type="hidden" name="departement" value={filtres.departement} />
        <input type="hidden" name="q" value={filtres.q} />
        <input type="hidden" name="scoreMin" value={filtres.scoreMin ?? ''} />
        <span className="text-sm text-encre-700">Ajouter les</span>
        <input name="nombre" type="number" min="1" max="500" defaultValue="20" className="champ w-24" />
        <span className="text-sm text-encre-700">premières rues « à traiter » du filtre à la vague</span>
        {selectVague}
        <button type="submit" className="btn btn-secondaire text-sm" disabled={vagues.length === 0}>
          Ajouter
        </button>
        {vagues.length === 0 && (
          <p className="w-full text-xs text-encre-500">
            <Link href="/prospection/vagues" className="underline">
              Créez d’abord une vague
            </Link>{' '}
            (brouillon ou validée).
          </p>
        )}
      </form>

      {zones.length === 0 ? (
        <Vide titre="Aucune rue" texte="Aucune rue ne correspond à ce filtre." />
      ) : (
        <form action={actionGroupeeZones} className="space-y-3">
          <input type="hidden" name="retour" value={retour} />
          <div className="carte overflow-x-auto p-0">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="px-3 py-2">
                    <CaseToutCocher name="codes" />
                  </th>
                  <th className="py-2 pr-3">Rang</th>
                  <th className="py-2 pr-3">Commune</th>
                  <th className="py-2 pr-3">Rue</th>
                  <th className="py-2 pr-3 text-right">Maisons (fioul / gaz)</th>
                  <th className="py-2 pr-3 text-right">Score moyen</th>
                  <th className="py-2 pr-3 text-right">Potentiel</th>
                  <th className="py-2 pr-3 text-right" title="Moyenne du carreau INSEE, pas un revenu de foyer">
                    Niveau de vie moyen (carreau)
                  </th>
                  <th className="py-2 pr-3">Statut</th>
                  <th className="py-2 pr-3">Vague</th>
                </tr>
              </thead>
              <tbody>
                {zones.map((z) => {
                  const s = STATUT_ZONE[z.statut]!;
                  return (
                    <tr key={z.codeZone} className="border-t border-encre-100">
                      <td className="px-3 py-1.5">
                        <input
                          type="checkbox"
                          name="codes"
                          value={z.codeZone}
                          aria-label={`Sélectionner ${z.rue}`}
                          disabled={z.statut === 'DISTRIBUEE'}
                        />
                      </td>
                      <td className="py-1.5 pr-3 text-encre-500">{nf(z.rangNational)}</td>
                      <td className="py-1.5 pr-3">
                        {z.commune} <span className="text-encre-500">({z.codePostal})</span>
                      </td>
                      <td className="py-1.5 pr-3">
                        <Link href={`/prospection/zones/${encodeURIComponent(z.codeZone)}`} className="font-semibold underline">
                          {z.rue}
                        </Link>
                      </td>
                      <td className="py-1.5 pr-3 text-right">
                        {nf(z.logements)} <span className="text-encre-500">({nf(z.fioul)} / {nf(z.gaz)})</span>
                      </td>
                      <td className="py-1.5 pr-3 text-right">{nf(z.scoreMoyen, 1)}</td>
                      <td className="py-1.5 pr-3 text-right font-semibold">{nf(z.potentiel, 1)}</td>
                      <td className="py-1.5 pr-3 text-right">
                        {z.niveauVieMoyen === null ? '—' : `${nf(z.niveauVieMoyen)} €`}
                      </td>
                      <td className="py-1.5 pr-3">
                        <span className={`badge ${s.badge}`}>{s.libelle}</span>
                      </td>
                      <td className="py-1.5 pr-3">
                        {z.vague ? (
                          <Link href={`/prospection/vagues/${z.vague.id}`} className="underline">
                            {z.vague.nom}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="carte flex flex-wrap items-center gap-2 p-4">
            <span className="text-sm text-encre-700">Rues cochées :</span>
            {selectVague}
            <button type="submit" name="operation" value="AJOUTER" className="btn btn-principal text-sm" disabled={vagues.length === 0}>
              Ajouter à la vague
            </button>
            <button type="submit" name="operation" value="EXCLURE" className="btn btn-secondaire text-sm">
              Exclure
            </button>
            <button type="submit" name="operation" value="A_TRAITER" className="btn btn-discret text-sm">
              Remettre à traiter
            </button>
            <p className="w-full text-xs text-encre-500">Les rues déjà distribuées ne sont jamais modifiées.</p>
          </div>
        </form>
      )}

      {pages > 1 && (
        <nav aria-label="Pagination" className="flex items-center justify-between gap-2 text-sm">
          {page > 1 ? (
            <Link href={`/prospection/zones${requeteFiltres(filtres, { page: String(page - 1) })}`} className="btn btn-secondaire text-sm">
              ← Précédente
            </Link>
          ) : (
            <span />
          )}
          <span className="text-encre-500">
            Page {nf(page)} / {nf(pages)}
          </span>
          {page < pages ? (
            <Link href={`/prospection/zones${requeteFiltres(filtres, { page: String(page + 1) })}`} className="btn btn-secondaire text-sm">
              Suivante →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
