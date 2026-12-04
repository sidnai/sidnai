import Link from 'next/link';
import type { ExistingHeating, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan, can } from '@/lib/auth/rbac';
import { Carte, Vide } from '@/components/ui';
import { changerStatutProspect, enregistrerNotesProspect } from './actions';
import {
  FILTRES_STATUT,
  TRI_DEMANDES,
  decouperNom,
  decouperPage,
  estConvertible,
  lireFiltreStatut,
  whereRetard,
  whereNonRetard,
} from './conversion';
import { FormulaireConversion } from './formulaire-conversion';
import { CANAUX, LIBELLE_CANAL, estCanal, estEnRetard } from '@/lib/prospection/priorite';

export const metadata = { title: 'Demandes entrantes — CRM Groupe FOURIER' };
export const dynamic = 'force-dynamic';

const PAR_PAGE = 50;

const STATUTS = [
  ['NOUVEAU', 'Nouveau'],
  ['RAPPELE', 'Rappelé'],
  ['QUALIFIE', 'Qualifié'],
  ['SIGNE', 'Signé'],
  ['NON_ELIGIBLE', 'Non éligible'],
  ['OPPOSITION', 'Opposition (effacer)'],
] as const;

const LIBELLE_STATUT: Record<string, { libelle: string; badge: string }> = {
  NOUVEAU: { libelle: 'Nouveau', badge: 'badge-info' },
  RAPPELE: { libelle: 'Rappelé', badge: 'badge-alerte' },
  QUALIFIE: { libelle: 'Qualifié', badge: 'badge-succes' },
  SIGNE: { libelle: 'Signé', badge: 'badge-succes' },
  NON_ELIGIBLE: { libelle: 'Non éligible', badge: 'badge-neutre' },
  OPPOSITION: { libelle: 'Opposition', badge: 'badge-danger' },
};

const CHAUFFAGE: Record<ExistingHeating, string> = {
  CHAUDIERE_FIOUL: 'Fioul',
  CHAUDIERE_GAZ: 'Gaz',
  CHAUDIERE_GPL: 'GPL / propane',
  CHAUDIERE_CHARBON: 'Charbon',
  ELECTRIQUE: 'Électrique',
  CHAUDIERE_BOIS: 'Bois',
  POMPE_A_CHALEUR: 'PAC',
  AUTRE: 'Autre',
  AUCUN: '—',
};

type Params = { statut?: string; dep?: string; q?: string; canal?: string; partenaire?: string; page?: string };

function lienFiltre(params: Params, modif: Partial<Params>): string {
  const p = { ...params, ...modif };
  const qs = new URLSearchParams();
  if (p.statut && p.statut !== 'a_traiter') qs.set('statut', p.statut);
  if (p.dep) qs.set('dep', p.dep);
  if (p.q) qs.set('q', p.q);
  if (p.canal) qs.set('canal', p.canal);
  if (p.partenaire) qs.set('partenaire', p.partenaire);
  if (p.page && p.page !== '1') qs.set('page', p.page);
  const s = qs.toString();
  return s ? `/prospects?${s}` : '/prospects';
}

export default async function PageProspects({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const peutConvertir = can(user.role, 'opportunity:write');

  const params = await searchParams;
  const filtre = lireFiltreStatut(params.statut);
  const dep = params.dep?.trim() || undefined;
  const q = params.q?.trim() || undefined;
  const canal = estCanal(params.canal) ? params.canal : undefined;
  const partenaireId = /^[a-z0-9]{1,40}$/i.test(params.partenaire ?? '') ? params.partenaire : undefined;
  const maintenant = new Date();
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1);

  const statuts = FILTRES_STATUT[filtre].statuts;
  const where: Prisma.ProspectWhereInput = {
    ...(statuts ? { status: { in: [...statuts] } } : {}),
    ...(filtre === 'en_retard' ? { rappelAvant: { lt: maintenant } } : {}),
    ...(dep ? { department: dep } : {}),
    ...(canal ? { canal } : {}),
    ...(partenaireId ? { partenaireId } : {}),
    ...(q
      ? {
          OR: [
            { nom: { contains: q, mode: 'insensitive' } },
            { telephone: { contains: q.replace(/[\s.]/g, '') } },
            { telephone: { contains: q } },
          ],
        }
      : {}),
  };

  // Onglet par défaut (« À traiter ») : les demandes en retard d'abord, puis les
  // autres ; dans chaque groupe, priorité décroissante, plus ancienne d'abord,
  // puis id (ordre total). Deux requêtes paginées, jamais toute la table.
  const retardsEnTete = filtre === 'a_traiter';
  const include = { partenaire: { select: { id: true, nom: true, code: true } } } as const;
  const orderBy = [...TRI_DEMANDES] as Prisma.ProspectOrderByWithRelationInput[];
  const nbRetardsFiltre = retardsEnTete ? await prisma.prospect.count({ where: { AND: [where, whereRetard(maintenant)] } }) : 0;
  const tranches = decouperPage(page, PAR_PAGE, nbRetardsFiltre);

  const [prospectsRetard, prospectsAutres, total, aTraiter, enRetard, departements, partenaires] = await Promise.all([
    retardsEnTete && tranches.enTete.take > 0
      ? prisma.prospect.findMany({ where: { AND: [where, whereRetard(maintenant)] }, orderBy, ...tranches.enTete, include })
      : Promise.resolve([]),
    !retardsEnTete || tranches.reste.take > 0
      ? prisma.prospect.findMany({
          where: retardsEnTete ? { AND: [where, whereNonRetard(maintenant)] } : where,
          orderBy,
          ...(retardsEnTete ? tranches.reste : { skip: (page - 1) * PAR_PAGE, take: PAR_PAGE }),
          include,
        })
      : Promise.resolve([]),
    prisma.prospect.count({ where }),
    prisma.prospect.count({ where: { status: { in: ['NOUVEAU', 'RAPPELE'] } } }),
    prisma.prospect.count({ where: whereRetard(maintenant) }),
    prisma.prospect.findMany({ distinct: ['department'], select: { department: true }, orderBy: { department: 'asc' } }),
    prisma.partenaire.findMany({ select: { id: true, nom: true, code: true }, orderBy: { nom: 'asc' } }),
  ]);

  const prospects = [...prospectsRetard, ...prospectsAutres];

  const codes = [...new Set(prospects.map((p) => p.codeZone).filter((c): c is string => !!c))];
  const zones = codes.length
    ? await prisma.zoneProspection.findMany({
        where: { codeZone: { in: codes } },
        select: { codeZone: true, commune: true, rue: true, codePostal: true },
      })
    : [];
  const zoneParCode = new Map(zones.map((z) => [z.codeZone, z]));
  const opportuniteIds = prospects.map((p) => p.opportunityId).filter((x): x is string => !!x);
  const opportunites = opportuniteIds.length
    ? await prisma.opportunity.findMany({
        where: { id: { in: opportuniteIds } },
        select: { id: true, reference: true },
      })
    : [];
  const referenceParId = new Map(opportunites.map((o) => [o.id, o.reference]));

  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-encre-900">Demandes entrantes</h1>
          <p className="text-sm text-encre-500">
            Tous canaux · {aTraiter} à traiter ·{' '}
            {enRetard > 0 ? (
              <Link
                href={lienFiltre(params, { statut: 'en_retard', page: undefined })}
                className="font-semibold text-rubis-700 underline"
                data-testid="compteur-retard"
              >
                {enRetard} en retard
              </Link>
            ) : (
              <span data-testid="compteur-retard">0 en retard</span>
            )}{' '}
            (rappel promis sous 48 h ouvrées)
          </p>
        </div>
        <a href="/api/prospects/retours" className="btn btn-secondaire text-sm">
          Exporter les retours (bilan de campagne)
        </a>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Filtrer par statut">
        {Object.entries(FILTRES_STATUT).map(([cle, f]) => (
          <Link
            key={cle}
            href={lienFiltre(params, { statut: cle, page: undefined })}
            className={`btn text-sm ${cle === filtre ? 'btn-principal' : 'btn-secondaire'}`}
            aria-current={cle === filtre ? 'page' : undefined}
          >
            {f.libelle}
          </Link>
        ))}
      </nav>

      <form method="get" action="/prospects" className="flex flex-wrap items-end gap-2">
        {filtre !== 'a_traiter' && <input type="hidden" name="statut" value={filtre} />}
        <label className="block">
          <span className="etiquette">Département</span>
          <select name="dep" defaultValue={dep ?? ''} className="champ w-auto">
            <option value="">Tous</option>
            {departements.map((d) => (
              <option key={d.department} value={d.department}>
                {d.department}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiquette">Canal</span>
          <select name="canal" defaultValue={canal ?? ''} className="champ w-auto">
            <option value="">Tous</option>
            {CANAUX.map((c) => (
              <option key={c} value={c}>
                {LIBELLE_CANAL[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="etiquette">Partenaire</span>
          <select name="partenaire" defaultValue={partenaireId ?? ''} className="champ w-auto">
            <option value="">Tous</option>
            {partenaires.map((pa) => (
              <option key={pa.id} value={pa.id}>
                {pa.nom} ({pa.code})
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-48 flex-1">
          <span className="etiquette">Recherche</span>
          <input name="q" defaultValue={q ?? ''} placeholder="Nom ou téléphone" className="champ" />
        </label>
        <button type="submit" className="btn btn-secondaire text-sm">
          Filtrer
        </button>
      </form>

      <p className="text-xs text-encre-500">
        {total} demande{total > 1 ? 's' : ''}
        {pages > 1 ? ` · page ${page} / ${pages}` : ''}
      </p>

      {prospects.length === 0 ? (
        <Vide
          titre="Aucune demande"
          texte={
            total === 0 && filtre === 'a_traiter' && !dep && !q && !canal && !partenaireId
              ? 'Les demandes du simulateur public /eligibilite apparaîtront ici.'
              : 'Aucune demande ne correspond à ces filtres.'
          }
        />
      ) : (
        prospects.map((p) => {
          const zone = p.codeZone ? zoneParCode.get(p.codeZone) : undefined;
          const statut = LIBELLE_STATUT[p.status] ?? { libelle: p.status, badge: 'badge-neutre' };
          const convertible = peutConvertir && estConvertible(p);
          const nom = decouperNom(p.nom);
          const retard = estEnRetard(p, maintenant);
          return (
            <Carte
              key={p.id}
              titre={
                <span className="flex flex-wrap items-center gap-2">
                  <span>
                    {p.nom} · {p.telephone}
                  </span>
                  <span className={`badge ${statut.badge}`}>{statut.libelle}</span>
                  {retard && (
                    <span className="badge badge-danger" data-testid="badge-retard">
                      En retard
                    </span>
                  )}
                </span>
              }
              action={
                <span className="shrink-0 text-right text-xs text-encre-500">
                  {p.createdAt.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}
                  <span className="block" data-testid="priorite">
                    Priorité <strong className="text-encre-900">{p.priorite}</strong>
                  </span>
                  {p.rappelAvant && (
                    <span className={`block ${retard ? 'font-semibold text-rubis-700' : ''}`}>
                      rappel avant le{' '}
                      {p.rappelAvant.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Paris' })}
                    </span>
                  )}
                </span>
              }
            >
              <p className="mb-1 text-sm text-encre-700" data-testid="canal">
                Canal : <strong>{LIBELLE_CANAL[p.canal]}</strong>
                {p.partenaire && (
                  <>
                    {' '}
                    · partenaire{' '}
                    <Link href={`/partenaires/${p.partenaire.id}`} className="font-semibold underline">
                      {p.partenaire.nom}
                    </Link>
                  </>
                )}
              </p>
              <p className="text-sm text-encre-700">
                {p.codePostal} ({p.department}) · {p.peopleCount} pers. · profil estimé{' '}
                <strong>{p.profilEstime}</strong> · {CHAUFFAGE[p.existingHeating]} ·{' '}
                {p.maison ? 'maison' : 'appartement'} ·{' '}
                {p.proprietaireOccupant ? 'propriétaire occupant' : 'non occupant'}
                {p.email ? ` · ${p.email}` : ''}
              </p>
              {p.codeZone && (
                <p className="mt-1 text-sm text-encre-700">
                  Courrier :{' '}
                  <Link href={`/prospection/zones/${encodeURIComponent(p.codeZone)}`} className="underline">
                    {zone ? `${zone.rue}, ${zone.commune}` : `zone ${p.codeZone}`}
                  </Link>
                  {!zone && <span className="text-xs text-encre-500"> (zone inconnue)</span>}
                </p>
              )}
              <p className="mt-1 text-xs text-encre-500">
                Profil déclaratif : à confirmer sur l’avis d’imposition avant toute annonce d’aide.
              </p>

              {p.opportunityId && (
                <p className="mt-2 text-sm">
                  <Link href={`/opportunites/${p.opportunityId}`} className="btn btn-secondaire text-sm">
                    Voir le dossier {referenceParId.get(p.opportunityId) ?? ''}
                  </Link>
                  {p.convertiLe && (
                    <span className="ml-2 text-xs text-encre-500">
                      converti le {p.convertiLe.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}
                    </span>
                  )}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-start gap-2">
                <form action={changerStatutProspect} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  <select name="status" defaultValue={p.status} className="champ w-auto" aria-label="Statut">
                    {STATUTS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="btn btn-secondaire text-sm">
                    Enregistrer
                  </button>
                </form>
              </div>

              {p.status !== 'OPPOSITION' && (
                <form action={enregistrerNotesProspect} className="mt-3 space-y-2">
                  <input type="hidden" name="id" value={p.id} />
                  <label className="block">
                    <span className="etiquette">Notes</span>
                    <textarea
                      name="notes"
                      defaultValue={p.notes ?? ''}
                      rows={2}
                      maxLength={4000}
                      className="champ"
                      placeholder="Appel, disponibilités, remarques…"
                    />
                  </label>
                  <button type="submit" className="btn btn-secondaire text-sm">
                    Enregistrer les notes
                  </button>
                </form>
              )}

              {convertible && (
                <details className="mt-3">
                  <summary className="btn btn-principal cursor-pointer text-sm">Convertir en dossier</summary>
                  <FormulaireConversion
                    valeurs={{
                      id: p.id,
                      firstName: nom.firstName,
                      lastName: nom.lastName,
                      phone: p.telephone,
                      email: p.email ?? '',
                      addressLine1: zone?.rue ?? '',
                      postalCode: p.codePostal,
                      city: zone && zone.codePostal === p.codePostal ? zone.commune : '',
                      adresseDepuisZone: !!zone,
                    }}
                  />
                </details>
              )}
            </Carte>
          );
        })
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-between gap-2" aria-label="Pagination">
          {page > 1 ? (
            <Link href={lienFiltre(params, { page: String(page - 1) })} className="btn btn-secondaire text-sm">
              ← Précédentes
            </Link>
          ) : (
            <span />
          )}
          {page < pages && (
            <Link href={lienFiltre(params, { page: String(page + 1) })} className="btn btn-secondaire text-sm">
              Suivantes →
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
