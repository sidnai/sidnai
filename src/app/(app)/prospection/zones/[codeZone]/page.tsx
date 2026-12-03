import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Carte, LigneInfo } from '@/components/ui';
import { ajouterZoneAVague, changerStatutZone, enregistrerEnvois, retirerZoneDeVague } from '../../actions';
import { EnTete, STATUT_DEMANDE, STATUT_VAGUE, STATUT_ZONE, SousNavigation, nf } from '../../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Rue ciblée — CRM Rapide Chauffage' };

const MAX_ADRESSES = 500;
const pct = (v: number | null) => (v === null ? '—' : `${nf(v * 100, 1)} %`);

export default async function PageZone({ params }: { params: Promise<{ codeZone: string }> }) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const { codeZone: brut } = await params;
  const codeZone = decodeURIComponent(brut);

  const zone = await prisma.zoneProspection.findUnique({
    where: { codeZone },
    include: { vague: { select: { id: true, nom: true, statut: true } } },
  });
  if (!zone) notFound();

  const [nbAdresses, adresses, demandes, vagues] = await Promise.all([
    prisma.adresseProspection.count({ where: { codeZone } }),
    prisma.adresseProspection.findMany({
      where: { codeZone },
      orderBy: [{ score: 'desc' }, { adresse: 'asc' }],
      take: MAX_ADRESSES,
      select: { id: true, adresse: true, energie: true, etiquette: true, dateDpe: true, score: true },
    }),
    prisma.prospect.findMany({
      where: { codeZone },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, nom: true, telephone: true, status: true, createdAt: true },
    }),
    prisma.vague.findMany({
      where: { statut: { in: ['BROUILLON', 'VALIDEE'] } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, nom: true },
    }),
  ]);

  const s = STATUT_ZONE[zone.statut]!;
  const distribuee = zone.statut === 'DISTRIBUEE';
  const vagueOuverte = zone.vague && (zone.vague.statut === 'BROUILLON' || zone.vague.statut === 'VALIDEE');

  return (
    <div className="space-y-5">
      <SousNavigation actif="/prospection/zones" />
      <EnTete
        titre={zone.rue}
        sousTitre={`${zone.commune} (${zone.codePostal}) · dép. ${zone.departement} · code zone ${zone.codeZone}`}
        action={<span className={`badge ${s.badge}`}>{s.libelle}</span>}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Carte titre="Indicateurs">
          <LigneInfo label="Rang national" valeur={nf(zone.rangNational)} />
          <LigneInfo label="Maisons cibles" valeur={nf(zone.logements)} />
          <LigneInfo
            label="Dont fioul / gaz / autres fossiles"
            valeur={`${nf(zone.fioul)} / ${nf(zone.gaz)} / ${nf(zone.autresFossiles)}`}
          />
          <LigneInfo label="Étiquettes G / F / E" valeur={`${nf(zone.etiquetteG)} / ${nf(zone.etiquetteF)} / ${nf(zone.etiquetteE)}`} />
          <LigneInfo label="Score moyen" valeur={nf(zone.scoreMoyen, 1)} />
          <LigneInfo label="Potentiel" valeur={nf(zone.potentiel, 1)} />
          <LigneInfo
            label="Niveau de vie moyen du carreau INSEE"
            valeur={zone.niveauVieMoyen === null ? '—' : `${nf(zone.niveauVieMoyen)} €`}
          />
          <LigneInfo label="Part de ménages pauvres (carreau)" valeur={pct(zone.partMenagesPauvres)} />
          <LigneInfo label="Part de propriétaires (carreau)" valeur={pct(zone.partProprietaires)} />
          <p className="mt-2 text-xs text-encre-500">
            Moyennes de carreau INSEE : elles ne décrivent aucun foyer en particulier.
          </p>
        </Carte>

        <Carte titre="Suivi">
          <LigneInfo
            label="Vague"
            valeur={
              zone.vague ? (
                <Link href={`/prospection/vagues/${zone.vague.id}`} className="underline">
                  {zone.vague.nom} ({STATUT_VAGUE[zone.vague.statut]!.libelle})
                </Link>
              ) : (
                '—'
              )
            }
          />
          <LigneInfo label="Distribuée le" valeur={zone.distribueeLe ? zone.distribueeLe.toLocaleDateString('fr-FR') : '—'} />
          <LigneInfo label="Demandes reçues" valeur={nf(demandes.length)} />

          <form action={enregistrerEnvois} className="mt-4 flex flex-wrap items-end gap-2">
            <input type="hidden" name="codeZone" value={zone.codeZone} />
            <label className="block">
              <span className="etiquette">Courriers réellement distribués</span>
              <input
                name="envois"
                type="number"
                min="0"
                defaultValue={zone.envois ?? ''}
                placeholder={`${zone.logements} (maisons cibles)`}
                className="champ w-48"
              />
            </label>
            <button type="submit" className="btn btn-secondaire text-sm">
              Enregistrer
            </button>
          </form>
          <p className="mt-1 text-xs text-encre-500">Vide = nombre de maisons cibles, utilisé pour le bilan.</p>

          {!distribuee && (
            <div className="mt-4 space-y-2 border-t border-encre-100 pt-4">
              {zone.vague && vagueOuverte ? (
                <form action={retirerZoneDeVague}>
                  <input type="hidden" name="codeZone" value={zone.codeZone} />
                  <input type="hidden" name="vagueId" value={zone.vague.id} />
                  <button type="submit" className="btn btn-discret text-sm">
                    Retirer de la vague « {zone.vague.nom} »
                  </button>
                </form>
              ) : (
                vagues.length > 0 && (
                  <form action={ajouterZoneAVague} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="codeZone" value={zone.codeZone} />
                    <select name="vagueId" className="champ w-auto">
                      {vagues.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.nom}
                        </option>
                      ))}
                    </select>
                    <button type="submit" className="btn btn-principal text-sm">
                      Ajouter à la vague
                    </button>
                  </form>
                )
              )}
              <form action={changerStatutZone} className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="codeZone" value={zone.codeZone} />
                <select name="statut" defaultValue={zone.statut === 'EXCLUE' ? 'EXCLUE' : 'A_TRAITER'} className="champ w-auto">
                  <option value="A_TRAITER">À traiter</option>
                  <option value="EXCLUE">Exclue</option>
                </select>
                <button type="submit" className="btn btn-secondaire text-sm">
                  Changer le statut
                </button>
              </form>
              <p className="text-xs text-encre-500">Changer le statut retire la rue de sa vague.</p>
            </div>
          )}
        </Carte>
      </div>

      <Carte
        titre="Demandes liées"
        action={
          <Link href="/prospects" className="text-sm font-semibold text-encre-700 underline">
            Toutes les demandes
          </Link>
        }
      >
        {demandes.length === 0 ? (
          <p className="text-sm text-encre-500">Aucune demande reçue avec ce code zone.</p>
        ) : (
          <ul className="divide-y divide-encre-100 text-sm">
            {demandes.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link href="/prospects" className="font-semibold underline">
                  {d.nom} · {d.telephone}
                </Link>
                <span className="text-encre-500">
                  {STATUT_DEMANDE[d.status]} · {d.createdAt.toLocaleDateString('fr-FR')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Carte>

      <Carte titre={`Adresses (${nf(nbAdresses)})`}>
        {adresses.length === 0 ? (
          <p className="text-sm text-encre-500">Aucune adresse rattachée à cette rue.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="py-1 pr-3">Adresse</th>
                  <th className="py-1 pr-3">Énergie</th>
                  <th className="py-1 pr-3">Étiquette</th>
                  <th className="py-1 pr-3">DPE du</th>
                  <th className="py-1 text-right">Score</th>
                </tr>
              </thead>
              <tbody>
                {adresses.map((a) => (
                  <tr key={a.id} className="border-t border-encre-100">
                    <td className="py-1.5 pr-3">{a.adresse}</td>
                    <td className="py-1.5 pr-3">{a.energie}</td>
                    <td className="py-1.5 pr-3">{a.etiquette}</td>
                    <td className="py-1.5 pr-3">{a.dateDpe ? a.dateDpe.toLocaleDateString('fr-FR') : '—'}</td>
                    <td className="py-1.5 text-right">{nf(a.score, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {nbAdresses > adresses.length && (
              <p className="mt-2 text-xs text-encre-500">
                {nf(adresses.length)} premières adresses affichées sur {nf(nbAdresses)}.
              </p>
            )}
          </div>
        )}
      </Carte>
    </div>
  );
}
