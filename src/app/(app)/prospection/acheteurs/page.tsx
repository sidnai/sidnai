import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Vide } from '@/components/ui';
import { actionGroupeeAcheteurs, ajouterPremieresAcheteurs } from './actions';
import { ENERGIES_CIBLES, ETIQUETTES_CIBLES, lireFiltresAcheteurs, requeteAcheteurs, sansVague, whereAcheteurs } from './filtres';
import { CaseToutCocher } from '../case-tout-cocher';
import { EnTete, STATUT_VAGUE, SousNavigation, nf } from '../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Acheteurs récents — CRM Groupe FOURIER' };

const PAR_PAGE = 50;
const ENERGIE: Record<string, string> = { FIOUL: 'Fioul', GAZ: 'Gaz', GPL: 'GPL', CHARBON: 'Charbon' };
const dateFr = (d: Date | null) => (d ? d.toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : '—');

export default async function PageAcheteurs({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const params = await searchParams;
  const filtres = lireFiltresAcheteurs(params);
  const pageDemandee = Number.parseInt(String(params.page ?? '1'), 10);
  const page = Number.isFinite(pageDemandee) && pageDemandee > 0 ? pageDemandee : 1;
  const message = typeof params.message === 'string' ? params.message : null;
  const where = whereAcheteurs(filtres);

  const [total, libres, adresses, departements, vagues] = await Promise.all([
    prisma.adresseProspection.count({ where }),
    prisma.adresseProspection.count({ where: { AND: [where, sansVague] } }),
    prisma.adresseProspection.findMany({
      where,
      orderBy: [{ score: 'desc' }, { dateAchat: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * PAR_PAGE,
      take: PAR_PAGE,
      select: {
        id: true,
        adresse: true,
        departement: true,
        dateAchat: true,
        dateDpe: true,
        energie: true,
        etiquette: true,
        score: true,
        vague: { select: { id: true, nom: true, statut: true } },
        zone: { select: { codeZone: true, rue: true, vague: { select: { id: true, nom: true, statut: true } } } },
      },
    }),
    prisma.adresseProspection.groupBy({ by: ['departement'], where: { source: 'ACHAT_DVF' }, orderBy: { departement: 'asc' } }),
    prisma.vague.findMany({
      where: { canal: 'COURRIER', statut: { in: ['BROUILLON', 'VALIDEE'] } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, nom: true },
    }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
  const retour = `/prospection/acheteurs${requeteAcheteurs(filtres, page > 1 ? { page: String(page) } : {})}`;

  const selectVague = (
    <select name="vagueId" className="champ w-auto" defaultValue={vagues[0]?.id ?? ''} aria-label="Vague de courrier">
      {vagues.length === 0 && <option value="">Aucune vague « courrier » ouverte</option>}
      {vagues.map((v) => (
        <option key={v.id} value={v.id}>
          {v.nom}
        </option>
      ))}
    </select>
  );

  return (
    <div className="space-y-5">
      <SousNavigation actif="/prospection/acheteurs" />
      <EnTete
        titre="Acheteurs récents d’une maison énergivore"
        sousTitre={`${nf(total)} adresse(s) pour ce filtre, dont ${nf(libres)} sans vague · triées par score décroissant`}
      />

      {message && <div className="alerte alerte-info">{message}</div>}

      <p className="text-sm text-encre-700">
        Maisons vendues récemment (DVF) dont le DPE établi autour de la vente indique un chauffage fossile et une étiquette E, F ou
        G. Ni le nom de l’acquéreur ni le prix ne sont conservés. Courrier adressé « Au résident » uniquement : voir la note de
        conformité du canal 2 avant tout envoi.
      </p>

      <form method="get" className="carte grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:items-end xl:grid-cols-7">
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
          <span className="etiquette">Mois d’achat</span>
          <input name="mois" type="month" defaultValue={filtres.mois} className="champ" />
        </label>
        <label className="block">
          <span className="etiquette">Étiquette</span>
          <select name="etiquette" defaultValue={filtres.etiquette} className="champ">
            <option value="">E, F, G</option>
            {ETIQUETTES_CIBLES.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiquette">Énergie</span>
          <select name="energie" defaultValue={filtres.energie} className="champ">
            <option value="">Toutes</option>
            {ENERGIES_CIBLES.map((e) => (
              <option key={e} value={e}>
                {ENERGIE[e]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiquette">Score minimum</span>
          <input name="scoreMin" type="number" step="0.1" min="0" max="100" defaultValue={filtres.scoreMin ?? ''} className="champ" />
        </label>
        <label className="block">
          <span className="etiquette">Vague</span>
          <select name="affectation" defaultValue={filtres.affectation} className="champ">
            <option value="">Toutes</option>
            <option value="LIBRES">Sans vague</option>
            <option value="AFFECTEES">Dans une vague</option>
          </select>
        </label>
        <div className="flex gap-2">
          <button type="submit" className="btn btn-principal text-sm">
            Filtrer
          </button>
          <Link href="/prospection/acheteurs" className="btn btn-discret text-sm">
            Effacer
          </Link>
        </div>
      </form>

      <form action={ajouterPremieresAcheteurs} className="carte flex flex-wrap items-end gap-2 p-4">
        <input type="hidden" name="retour" value={retour} />
        <input type="hidden" name="departement" value={filtres.departement} />
        <input type="hidden" name="mois" value={filtres.mois} />
        <input type="hidden" name="etiquette" value={filtres.etiquette} />
        <input type="hidden" name="energie" value={filtres.energie} />
        <input type="hidden" name="scoreMin" value={filtres.scoreMin ?? ''} />
        <span className="text-sm text-encre-700">Affecter les</span>
        <input name="nombre" type="number" min="1" max="5000" defaultValue="100" className="champ w-24" aria-label="Nombre d’adresses" />
        <span className="text-sm text-encre-700">premières adresses sans vague du filtre à la vague</span>
        {selectVague}
        <button type="submit" className="btn btn-secondaire text-sm" disabled={vagues.length === 0}>
          Affecter
        </button>
        {vagues.length === 0 && (
          <p className="w-full text-xs text-encre-500">
            <Link href="/prospection/vagues" className="underline">
              Créez d’abord une vague « courrier adressé »
            </Link>{' '}
            (brouillon ou validée).
          </p>
        )}
      </form>

      {adresses.length === 0 ? (
        <Vide
          titre="Aucune adresse"
          texte="Aucune adresse ne correspond à ce filtre. Les adresses du canal 2 sont chargées par scripts/prospection/acheteurs-dvf.mts --importer."
        />
      ) : (
        <form action={actionGroupeeAcheteurs} className="space-y-3">
          <input type="hidden" name="retour" value={retour} />
          <div className="carte overflow-x-auto p-0">
            <table className="w-full min-w-[56rem] text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="px-3 py-2">
                    <CaseToutCocher name="ids" />
                  </th>
                  <th className="py-2 pr-3">Adresse</th>
                  <th className="py-2 pr-3">Dép.</th>
                  <th className="py-2 pr-3">Achat</th>
                  <th className="py-2 pr-3">DPE</th>
                  <th className="py-2 pr-3">Énergie</th>
                  <th className="py-2 pr-3">Étiquette</th>
                  <th className="py-2 pr-3 text-right">Score</th>
                  <th className="py-2 pr-3">Vague</th>
                </tr>
              </thead>
              <tbody>
                {adresses.map((a) => {
                  // Rue déjà dans une vague : la maison y reçoit déjà le courrier de la rue.
                  const vagueRue = a.zone?.vague ?? null;
                  const verrouillee = (!!a.vague && !['BROUILLON', 'VALIDEE'].includes(a.vague.statut)) || (!!vagueRue && !a.vague);
                  return (
                    <tr key={a.id} className="border-t border-encre-100">
                      <td className="px-3 py-1.5">
                        <input type="checkbox" name="ids" value={a.id} aria-label={`Sélectionner ${a.adresse}`} disabled={verrouillee} />
                      </td>
                      <td className="py-1.5 pr-3">
                        {a.adresse}
                        {a.zone && (
                          <span className="block text-xs text-encre-500">
                            Rue{' '}
                            <Link href={`/prospection/zones/${encodeURIComponent(a.zone.codeZone)}`} className="underline">
                              {a.zone.rue}
                            </Link>
                            {vagueRue ? (
                              <>
                                {' '}
                                · dans la vague{' '}
                                <Link href={`/prospection/vagues/${vagueRue.id}`} className="font-semibold underline">
                                  {vagueRue.nom}
                                </Link>{' '}
                                ({STATUT_VAGUE[vagueRue.statut]?.libelle}) : courrier de la rue, pas d’affectation directe
                              </>
                            ) : (
                              ' · sans vague'
                            )}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 pr-3">{a.departement}</td>
                      <td className="py-1.5 pr-3">{dateFr(a.dateAchat)}</td>
                      <td className="py-1.5 pr-3">{dateFr(a.dateDpe)}</td>
                      <td className="py-1.5 pr-3">{ENERGIE[a.energie] ?? a.energie}</td>
                      <td className="py-1.5 pr-3 font-semibold">{a.etiquette}</td>
                      <td className="py-1.5 pr-3 text-right font-semibold">{nf(a.score, 1)}</td>
                      <td className="py-1.5 pr-3">
                        {a.vague ? (
                          <Link href={`/prospection/vagues/${a.vague.id}`} className="underline">
                            {a.vague.nom}
                          </Link>
                        ) : vagueRue ? (
                          <Link href={`/prospection/vagues/${vagueRue.id}`} className="underline">
                            {vagueRue.nom} (par la rue)
                          </Link>
                        ) : (
                          '—'
                        )}
                        {a.vague && <span className="ml-1 text-xs text-encre-500">({STATUT_VAGUE[a.vague.statut]?.libelle})</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="carte flex flex-wrap items-center gap-2 p-4">
            <span className="text-sm text-encre-700">Adresses cochées :</span>
            {selectVague}
            <button type="submit" name="operation" value="AFFECTER" className="btn btn-principal text-sm" disabled={vagues.length === 0}>
              Affecter à la vague
            </button>
            <button type="submit" name="operation" value="RETIRER" className="btn btn-discret text-sm">
              Retirer de leur vague
            </button>
            <p className="w-full text-xs text-encre-500">
              Les adresses d’une vague distribuée ou clôturée ne sont jamais déplacées ; une adresse dont la rue est déjà dans une
              vague n’est jamais affectée directement (elle recevrait deux courriers). Score 0–100 : énergie et étiquette comme au
              canal 1, plus la récence de l’achat (heuristique à recalibrer avec les retours).
            </p>
          </div>
        </form>
      )}

      {pages > 1 && (
        <nav aria-label="Pagination" className="flex items-center justify-between gap-2 text-sm">
          {page > 1 ? (
            <Link href={`/prospection/acheteurs${requeteAcheteurs(filtres, { page: String(page - 1) })}`} className="btn btn-secondaire text-sm">
              ← Précédente
            </Link>
          ) : (
            <span />
          )}
          <span className="text-encre-500">
            Page {nf(page)} / {nf(pages)}
          </span>
          {page < pages ? (
            <Link href={`/prospection/acheteurs${requeteAcheteurs(filtres, { page: String(page + 1) })}`} className="btn btn-secondaire text-sm">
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
