import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { bilanVague } from '@/lib/prospection/crm';
import { CANAUX, LIBELLE_CANAL } from '@/lib/prospection/priorite';
import { Carte, Vide } from '@/components/ui';
import { CANAL_VAGUE, EnTete, STATUT_VAGUE, STATUT_ZONE, SousNavigation, nf, taux } from './commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Prospection — CRM Groupe FOURIER' };

function Chiffre({ libelle, valeur, detail }: { libelle: string; valeur: string; detail?: string }) {
  return (
    <div className="carte p-4">
      <p className="text-[11px] font-bold uppercase tracking-wide text-encre-500">{libelle}</p>
      <p className="mt-1 text-xl font-bold text-encre-900">{valeur}</p>
      {detail && <p className="mt-0.5 text-xs text-encre-500">{detail}</p>}
    </div>
  );
}

export default async function TableauProspection() {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');

  const [nbRues, nbAdresses, parStatut, nbVagues, demandesParStatut, parDepartement, demandesParDep, top, vagues] =
    await Promise.all([
      prisma.zoneProspection.count(),
      prisma.adresseProspection.count(),
      prisma.zoneProspection.groupBy({ by: ['statut'], _count: { _all: true } }),
      prisma.vague.count(),
      prisma.prospect.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.zoneProspection.groupBy({
        by: ['departement'],
        _count: { _all: true },
        _sum: { logements: true, potentiel: true },
        orderBy: { departement: 'asc' },
      }),
      prisma.prospect.groupBy({ by: ['department'], _count: { _all: true } }),
      prisma.zoneProspection.findMany({
        where: { statut: 'A_TRAITER' },
        orderBy: { potentiel: 'desc' },
        take: 10,
        select: { codeZone: true, rangNational: true, commune: true, codePostal: true, rue: true, logements: true, potentiel: true },
      }),
      prisma.vague.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { zones: { select: { codeZone: true, logements: true, envois: true } } },
      }),
    ]);

  // Pilotage tous canaux : demandes, qualifiées, signées et retards de rappel.
  const maintenant = new Date();
  const [parCanalStatut, retardsParCanal, topPartenaires] = await Promise.all([
    prisma.prospect.groupBy({ by: ['canal', 'status'], _count: { _all: true } }),
    prisma.prospect.groupBy({
      by: ['canal'],
      where: { status: 'NOUVEAU', rappelAvant: { lt: maintenant } },
      _count: { _all: true },
    }),
    prisma.prospect.groupBy({
      by: ['partenaireId'],
      where: { partenaireId: { not: null } },
      _count: { partenaireId: true },
      orderBy: { _count: { partenaireId: 'desc' } },
      take: 5,
    }),
  ]);
  const idsTop = topPartenaires.map((t) => t.partenaireId).filter((x): x is string => !!x);
  const [partenairesTop, statutsTop] = idsTop.length
    ? await Promise.all([
        prisma.partenaire.findMany({ where: { id: { in: idsTop } }, select: { id: true, nom: true, code: true, type: true } }),
        prisma.prospect.groupBy({ by: ['partenaireId', 'status'], where: { partenaireId: { in: idsTop } }, _count: { _all: true } }),
      ])
    : [[], []];
  const nomPartenaire = new Map(partenairesTop.map((p) => [p.id, p]));
  const lignesCanaux = CANAUX.map((canal) => {
    const lignes = parCanalStatut.filter((l) => l.canal === canal);
    const n = (...st: string[]) => lignes.filter((l) => st.includes(l.status)).reduce((t, l) => t + l._count._all, 0);
    const total = lignes.reduce((t, l) => t + l._count._all, 0);
    const qualifiees = n('QUALIFIE', 'SIGNE');
    return {
      canal,
      total,
      qualifiees,
      signees: n('SIGNE'),
      tauxQualification: total > 0 ? (qualifiees / total) * 100 : null,
      retards: retardsParCanal.find((r) => r.canal === canal)?._count._all ?? 0,
    };
  }).filter((l) => l.total > 0);
  const totalCanaux = lignesCanaux.reduce(
    (t, l) => ({ total: t.total + l.total, qualifiees: t.qualifiees + l.qualifiees, signees: t.signees + l.signees, retards: t.retards + l.retards }),
    { total: 0, qualifiees: 0, signees: 0, retards: 0 },
  );

  const codesVagues = vagues.flatMap((v) => v.zones.map((z) => z.codeZone));
  const demandesVagues = codesVagues.length
    ? await prisma.prospect.findMany({ where: { codeZone: { in: codesVagues } }, select: { codeZone: true, status: true } })
    : [];

  const statut = (s: string) => parStatut.find((p) => p.statut === s)?._count._all ?? 0;
  const demandes = (...s: string[]) =>
    demandesParStatut.filter((d) => s.includes(d.status)).reduce((t, d) => t + d._count._all, 0);
  const totalDemandes = demandesParStatut.reduce((t, d) => t + d._count._all, 0);
  const demandesDep = new Map(demandesParDep.map((d) => [d.department, d._count._all]));

  return (
    <div className="space-y-5">
      <SousNavigation actif="/prospection" />
      <EnTete
        titre="Prospection"
        sousTitre="Canal 1 : rues ciblées (DPE ADEME × revenus INSEE), vagues d’envoi et retours du simulateur."
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Chiffre libelle="Rues ciblées" valeur={nf(nbRues)} detail={`${nf(statut('A_TRAITER'))} à traiter`} />
        <Chiffre libelle="Adresses" valeur={nf(nbAdresses)} detail="maisons cibles importées" />
        <Chiffre libelle="Vagues" valeur={nf(nbVagues)} />
        <Chiffre
          libelle="Demandes reçues"
          valeur={nf(totalDemandes)}
          detail={`${nf(demandes('QUALIFIE', 'SIGNE'))} qualifiées · ${nf(demandes('SIGNE'))} signées`}
        />
      </div>

      <Carte
        titre="Demandes par canal"
        action={
          <Link href="/prospects?statut=tous" className="text-sm font-semibold text-encre-700 underline">
            Toutes les demandes
          </Link>
        }
      >
        {lignesCanaux.length === 0 ? (
          <p className="text-sm text-encre-500">Aucune demande reçue pour l’instant.</p>
        ) : (
          <div className="overflow-x-auto" data-testid="bloc-canaux">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="py-1 pr-3">Canal</th>
                  <th className="py-1 pr-3 text-right">Demandes</th>
                  <th className="py-1 pr-3 text-right">Qualifiées</th>
                  <th className="py-1 pr-3 text-right">Signées</th>
                  <th className="py-1 pr-3 text-right">Taux de qualification</th>
                  <th className="py-1 text-right">En retard</th>
                </tr>
              </thead>
              <tbody>
                {lignesCanaux.map((l) => (
                  <tr key={l.canal} className="border-t border-encre-100">
                    <td className="py-1.5 pr-3">
                      <Link href={`/prospects?statut=tous&canal=${l.canal}`} className="font-semibold underline">
                        {LIBELLE_CANAL[l.canal]}
                      </Link>
                    </td>
                    <td className="py-1.5 pr-3 text-right">{nf(l.total)}</td>
                    <td className="py-1.5 pr-3 text-right">{nf(l.qualifiees)}</td>
                    <td className="py-1.5 pr-3 text-right">{nf(l.signees)}</td>
                    <td className="py-1.5 pr-3 text-right">{taux(l.tauxQualification)}</td>
                    <td className={`py-1.5 text-right ${l.retards > 0 ? 'font-bold text-rubis-700' : ''}`}>
                      {nf(l.retards)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 border-encre-300 font-semibold">
                  <td className="py-1.5 pr-3">Total</td>
                  <td className="py-1.5 pr-3 text-right">{nf(totalCanaux.total)}</td>
                  <td className="py-1.5 pr-3 text-right">{nf(totalCanaux.qualifiees)}</td>
                  <td className="py-1.5 pr-3 text-right">{nf(totalCanaux.signees)}</td>
                  <td className="py-1.5 pr-3 text-right">
                    {taux(totalCanaux.total > 0 ? (totalCanaux.qualifiees / totalCanaux.total) * 100 : null)}
                  </td>
                  <td className="py-1.5 text-right">{nf(totalCanaux.retards)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-encre-500">
          Qualifiées : statut Qualifié ou Signé. En retard : demande Nouvelle dont l’échéance de rappel (48 h ouvrées)
          est dépassée.
        </p>
      </Carte>

      <Carte titre="Partenaires les plus actifs">
        {topPartenaires.length === 0 ? (
          <p className="text-sm text-encre-500">Aucune demande apportée par un partenaire pour l’instant.</p>
        ) : (
          <div className="overflow-x-auto" data-testid="bloc-partenaires">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="py-1 pr-3">Partenaire</th>
                  <th className="py-1 pr-3 text-right">Demandes</th>
                  <th className="py-1 pr-3 text-right">Qualifiées</th>
                  <th className="py-1 text-right">Signées</th>
                </tr>
              </thead>
              <tbody>
                {topPartenaires.map((t) => {
                  const pa = t.partenaireId ? nomPartenaire.get(t.partenaireId) : undefined;
                  const st = statutsTop.filter((x) => x.partenaireId === t.partenaireId);
                  const n = (...s: string[]) => st.filter((x) => s.includes(x.status)).reduce((a, x) => a + x._count._all, 0);
                  return (
                    <tr key={t.partenaireId} className="border-t border-encre-100">
                      <td className="py-1.5 pr-3">
                        <Link href={`/partenaires/${t.partenaireId}`} className="font-semibold underline">
                          {pa?.nom ?? 'Partenaire supprimé'}
                        </Link>
                        {pa && <span className="block text-xs text-encre-500">{pa.code}</span>}
                      </td>
                      <td className="py-1.5 pr-3 text-right">{nf(t._count.partenaireId)}</td>
                      <td className="py-1.5 pr-3 text-right">{nf(n('QUALIFIE', 'SIGNE'))}</td>
                      <td className="py-1.5 text-right">{nf(n('SIGNE'))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Carte>

      <Carte titre="Rues par statut">
        <div className="flex flex-wrap gap-2">
          {Object.entries(STATUT_ZONE).map(([cle, s]) => (
            <Link key={cle} href={`/prospection/zones?statut=${cle}`} className={`badge ${s.badge}`}>
              {s.libelle} : {nf(statut(cle))}
            </Link>
          ))}
        </div>
      </Carte>

      <Carte
        titre="Top 10 des rues à traiter"
        action={
          <Link href="/prospection/zones?statut=A_TRAITER" className="text-sm font-semibold text-encre-700 underline">
            Toutes les rues
          </Link>
        }
      >
        {top.length === 0 ? (
          <p className="text-sm text-encre-500">Aucune rue à traiter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="py-1 pr-3">Rang</th>
                  <th className="py-1 pr-3">Commune</th>
                  <th className="py-1 pr-3">Rue</th>
                  <th className="py-1 pr-3 text-right">Maisons</th>
                  <th className="py-1 text-right">Potentiel</th>
                </tr>
              </thead>
              <tbody>
                {top.map((z) => (
                  <tr key={z.codeZone} className="border-t border-encre-100">
                    <td className="py-1.5 pr-3 text-encre-500">{nf(z.rangNational)}</td>
                    <td className="py-1.5 pr-3">
                      {z.commune} <span className="text-encre-500">({z.codePostal})</span>
                    </td>
                    <td className="py-1.5 pr-3">
                      <Link href={`/prospection/zones/${encodeURIComponent(z.codeZone)}`} className="font-semibold underline">
                        {z.rue}
                      </Link>
                    </td>
                    <td className="py-1.5 pr-3 text-right">{nf(z.logements)}</td>
                    <td className="py-1.5 text-right font-semibold">{nf(z.potentiel, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Carte>

      <Carte
        titre="Dernières vagues"
        action={
          <Link href="/prospection/vagues" className="text-sm font-semibold text-encre-700 underline">
            Toutes les vagues
          </Link>
        }
      >
        {vagues.length === 0 ? (
          <Vide titre="Aucune vague" texte="Créez une vague puis ajoutez-y des rues depuis la liste des rues." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="py-1 pr-3">Vague</th>
                  <th className="py-1 pr-3">Statut</th>
                  <th className="py-1 pr-3 text-right">Rues</th>
                  <th className="py-1 pr-3 text-right">Envois</th>
                  <th className="py-1 pr-3 text-right">Réponses</th>
                  <th className="py-1 pr-3 text-right">Signés</th>
                  <th className="py-1 text-right">Taux de réponse</th>
                </tr>
              </thead>
              <tbody>
                {vagues.map((v) => {
                  const b = bilanVague(v.zones, demandesVagues);
                  const s = STATUT_VAGUE[v.statut]!;
                  return (
                    <tr key={v.id} className="border-t border-encre-100">
                      <td className="py-1.5 pr-3">
                        <Link href={`/prospection/vagues/${v.id}`} className="font-semibold underline">
                          {v.nom}
                        </Link>
                        <span className="block text-xs text-encre-500">{CANAL_VAGUE[v.canal]}</span>
                      </td>
                      <td className="py-1.5 pr-3">
                        <span className={`badge ${s.badge}`}>{s.libelle}</span>
                      </td>
                      <td className="py-1.5 pr-3 text-right">{nf(v.zones.length)}</td>
                      <td className="py-1.5 pr-3 text-right">{nf(b.envois)}</td>
                      <td className="py-1.5 pr-3 text-right">{nf(b.reponses)}</td>
                      <td className="py-1.5 pr-3 text-right">{nf(b.signes)}</td>
                      <td className="py-1.5 text-right">{taux(b.tauxReponse)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Carte>

      <Carte titre="Par département">
        <div className="max-h-[32rem] overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-white text-xs text-encre-500">
              <tr>
                <th className="py-1 pr-3">Dép.</th>
                <th className="py-1 pr-3 text-right">Rues</th>
                <th className="py-1 pr-3 text-right">Maisons</th>
                <th className="py-1 pr-3 text-right">Potentiel</th>
                <th className="py-1 text-right">Demandes</th>
              </tr>
            </thead>
            <tbody>
              {parDepartement.map((d) => (
                <tr key={d.departement} className="border-t border-encre-100">
                  <td className="py-1.5 pr-3">
                    <Link href={`/prospection/zones?departement=${d.departement}`} className="font-semibold underline">
                      {d.departement}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-3 text-right">{nf(d._count._all)}</td>
                  <td className="py-1.5 pr-3 text-right">{nf(d._sum.logements)}</td>
                  <td className="py-1.5 pr-3 text-right">{nf(d._sum.potentiel)}</td>
                  <td className="py-1.5 text-right">{nf(demandesDep.get(d.departement) ?? 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-encre-500">
          Demandes : toutes les demandes du simulateur du département, avec ou sans code zone.
        </p>
      </Carte>
    </div>
  );
}
