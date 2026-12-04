import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { bilanVague, statutsSuivantsVague, vagueModifiable } from '@/lib/prospection/crm';
import { STATUTS_OPPORTUNITE_SIGNES } from '@/lib/prospection/partenaires';
import { Carte, LigneInfo, Vide } from '@/components/ui';
import { changerStatutVague, retirerZoneDeVague, supprimerVague } from '../../actions';
import { retirerAcheteursDeVague } from '../../acheteurs/actions';
import { codeQrAcheteurs } from '@/lib/prospection/dvf';
import { CANAL_VAGUE, EnTete, STATUT_VAGUE, SousNavigation, nf, taux } from '../../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Vague d’envoi — CRM Groupe FOURIER' };

const ACTION_STATUT: Record<string, string> = {
  BROUILLON: 'Repasser en brouillon',
  VALIDEE: 'Valider la vague',
  DISTRIBUEE: 'Marquer comme distribuée',
  CLOTUREE: 'Clôturer (bilan définitif)',
};

export default async function PageVague({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const { id } = await params;

  const vague = await prisma.vague.findUnique({
    where: { id },
    include: {
      zones: {
        orderBy: { potentiel: 'desc' },
        select: {
          codeZone: true,
          commune: true,
          codePostal: true,
          rue: true,
          logements: true,
          envois: true,
          potentiel: true,
          statut: true,
        },
      },
    },
  });
  if (!vague) notFound();

  const codes = vague.zones.map((z) => z.codeZone);
  const [directes, nbDirectes, demandesDirectes] = await Promise.all([
    prisma.adresseProspection.findMany({
      where: { vagueId: id },
      orderBy: [{ score: 'desc' }, { id: 'asc' }],
      take: 50,
      select: { id: true, adresse: true, dateAchat: true, etiquette: true, score: true },
    }),
    prisma.adresseProspection.count({ where: { vagueId: id } }),
    prisma.prospect.count({ where: { codeZone: codeQrAcheteurs(id) } }),
  ]);
  const codeDirect = codeQrAcheteurs(id);
  const [demandesBrutes, nbAdresses] = await Promise.all([
    prisma.prospect.findMany({
      where: { codeZone: { in: [...codes, codeDirect] } },
      select: { codeZone: true, status: true, opportunityId: true },
    }),
    codes.length ? prisma.adresseProspection.count({ where: { codeZone: { in: codes } } }) : Promise.resolve(0),
  ]);
  // Une demande convertie compte comme signée dès que son dossier l'est.
  const idsOpp = demandesBrutes.map((d) => d.opportunityId).filter((x): x is string => !!x);
  const oppSignees = new Set(
    idsOpp.length
      ? (
          await prisma.opportunity.findMany({
            where: { id: { in: idsOpp }, status: { in: [...STATUTS_OPPORTUNITE_SIGNES] } },
            select: { id: true },
          })
        ).map((o) => o.id)
      : [],
  );
  const demandes = demandesBrutes.map((d) => ({
    codeZone: d.codeZone,
    status: d.status,
    signee: !!d.opportunityId && oppSignees.has(d.opportunityId),
  }));
  // Les adresses affectées directement (canal 2) comptent comme une « rue »
  // virtuelle : un courrier par adresse, code QR DVF-<vague>.
  const bilan = bilanVague(
    [...vague.zones, ...(nbDirectes ? [{ codeZone: codeDirect, logements: nbDirectes, envois: null }] : [])],
    demandes,
  );
  const s = STATUT_VAGUE[vague.statut]!;
  const modifiable = vagueModifiable(vague.statut);
  const suivants = statutsSuivantsVague(vague.statut);
  const maisons = vague.zones.reduce((t, z) => t + z.logements, 0);

  return (
    <div className="space-y-5">
      <SousNavigation actif="/prospection/vagues" />
      <EnTete
        titre={vague.nom}
        sousTitre={`${CANAL_VAGUE[vague.canal]} · ${nf(vague.zones.length)} rue(s) · ${nf(maisons)} maisons cibles`}
        action={<span className={`badge ${s.badge}`}>{s.libelle}</span>}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Carte titre="Vague">
          <LigneInfo label="Canal" valeur={CANAL_VAGUE[vague.canal]} />
          <LigneInfo label="Prévue le" valeur={vague.prevueLe ? vague.prevueLe.toLocaleDateString('fr-FR') : '—'} />
          <LigneInfo
            label="Distribuée le"
            valeur={vague.distribueeLe ? vague.distribueeLe.toLocaleDateString('fr-FR') : '—'}
          />
          <LigneInfo label="Adresses importées des rues" valeur={nf(nbAdresses)} />
          {vague.notes && <p className="mt-2 whitespace-pre-line text-sm text-encre-700">{vague.notes}</p>}

          {suivants.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {suivants.map((st) => (
                <form key={st} action={changerStatutVague}>
                  <input type="hidden" name="id" value={vague.id} />
                  <input type="hidden" name="statut" value={st} />
                  <button
                    type="submit"
                    className={`btn text-sm ${st === 'BROUILLON' ? 'btn-discret' : 'btn-principal'}`}
                    disabled={st !== 'BROUILLON' && vague.zones.length === 0 && nbDirectes === 0}
                  >
                    {ACTION_STATUT[st]}
                  </button>
                </form>
              ))}
            </div>
          )}
          {vague.statut === 'VALIDEE' && (
            <p className="mt-2 text-xs text-encre-500">
              « Distribuée » date la vague et chacune de ses rues ; les rues ne seront plus modifiables.
            </p>
          )}
        </Carte>

        <Carte titre="Bilan">
          <LigneInfo label="Envois" valeur={nf(bilan.envois)} />
          <LigneInfo label="Réponses (demandes du simulateur)" valeur={nf(bilan.reponses)} />
          <LigneInfo label="Qualifiés" valeur={nf(bilan.qualifies)} />
          <LigneInfo label="Signés" valeur={nf(bilan.signes)} />
          <LigneInfo label="Taux de réponse" valeur={taux(bilan.tauxReponse)} />
          <LigneInfo label="Taux de signature" valeur={taux(bilan.tauxSignature)} />
          <p className="mt-2 text-xs text-encre-500">
            Envois = courriers déclarés par rue, à défaut le nombre de maisons cibles.
          </p>
        </Carte>
      </div>

      <Carte titre="Exports">
        <div className="flex flex-wrap gap-2">
          <a href={`/api/prospection/vagues/${vague.id}/zones`} className="btn btn-secondaire text-sm">
            Rues (imprimeur / boîtage)
          </a>
          <a href={`/api/prospection/vagues/${vague.id}/adresses`} className="btn btn-secondaire text-sm">
            Adresses (courrier adressé)
          </a>
        </div>
        <p className="mt-2 text-xs text-encre-500">
          CSV « ; » compatible Excel. L’export des adresses est un traitement de données personnelles : il est journalisé et
          exclut la liste d’opposition.
        </p>
      </Carte>

      <Carte
        titre={`Rues de la vague (${nf(vague.zones.length)})`}
        action={
          modifiable ? (
            <Link href="/prospection/zones?statut=A_TRAITER" className="text-sm font-semibold text-encre-700 underline">
              Ajouter des rues
            </Link>
          ) : undefined
        }
      >
        {vague.zones.length === 0 ? (
          <Vide titre="Aucune rue" texte="Ajoutez des rues depuis la liste des rues (cases à cocher ou « N premières »)." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[44rem] text-left text-sm">
              <thead className="text-xs text-encre-500">
                <tr>
                  <th className="py-1 pr-3">Commune</th>
                  <th className="py-1 pr-3">Rue</th>
                  <th className="py-1 pr-3 text-right">Envois</th>
                  <th className="py-1 pr-3 text-right">Réponses</th>
                  <th className="py-1 pr-3 text-right">Qualifiés</th>
                  <th className="py-1 pr-3 text-right">Signés</th>
                  <th className="py-1 pr-3 text-right">Taux</th>
                  {modifiable && <th className="py-1" />}
                </tr>
              </thead>
              <tbody>
                {vague.zones.map((z) => {
                  const b = bilanVague([z], demandes);
                  return (
                    <tr key={z.codeZone} className="border-t border-encre-100">
                      <td className="py-1.5 pr-3">
                        {z.commune} <span className="text-encre-500">({z.codePostal})</span>
                      </td>
                      <td className="py-1.5 pr-3">
                        <Link href={`/prospection/zones/${encodeURIComponent(z.codeZone)}`} className="font-semibold underline">
                          {z.rue}
                        </Link>
                      </td>
                      <td className="py-1.5 pr-3 text-right">
                        {nf(b.envois)}
                        {z.envois === null && <span className="text-encre-500"> *</span>}
                      </td>
                      <td className="py-1.5 pr-3 text-right">{nf(b.reponses)}</td>
                      <td className="py-1.5 pr-3 text-right">{nf(b.qualifies)}</td>
                      <td className="py-1.5 pr-3 text-right">{nf(b.signes)}</td>
                      <td className="py-1.5 pr-3 text-right">{taux(b.tauxReponse)}</td>
                      {modifiable && (
                        <td className="py-1.5 text-right">
                          <form action={retirerZoneDeVague}>
                            <input type="hidden" name="codeZone" value={z.codeZone} />
                            <input type="hidden" name="vagueId" value={vague.id} />
                            <button type="submit" className="btn btn-discret text-xs">
                              Retirer
                            </button>
                          </form>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-encre-500">* nombre de maisons cibles, faute d’envois déclarés sur la fiche de la rue.</p>
          </div>
        )}
      </Carte>

      <Carte
        titre={`Adresses affectées directement (canal 2) : ${nf(nbDirectes)}`}
        action={
          modifiable && vague.canal === 'COURRIER' ? (
            <Link href="/prospection/acheteurs?affectation=LIBRES" className="text-sm font-semibold text-encre-700 underline">
              Ajouter des acheteurs récents
            </Link>
          ) : undefined
        }
      >
        {nbDirectes === 0 ? (
          <p className="text-sm text-encre-500">Aucune adresse affectée directement à cette vague.</p>
        ) : (
          <>
            <p className="text-sm text-encre-700">
              Incluses dans l’export « Adresses (courrier adressé) », QR code {codeQrAcheteurs(vague.id)} ·{' '}
              {nf(demandesDirectes)} demande(s) reçue(s) avec ce code.
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-sm">
                <thead className="text-xs text-encre-500">
                  <tr>
                    <th className="py-1 pr-3">Adresse</th>
                    <th className="py-1 pr-3">Achat</th>
                    <th className="py-1 pr-3">Étiquette</th>
                    <th className="py-1 pr-3 text-right">Score</th>
                    {modifiable && <th className="py-1" />}
                  </tr>
                </thead>
                <tbody>
                  {directes.map((a) => (
                    <tr key={a.id} className="border-t border-encre-100">
                      <td className="py-1.5 pr-3">{a.adresse}</td>
                      <td className="py-1.5 pr-3">{a.dateAchat ? a.dateAchat.toLocaleDateString('fr-FR', { timeZone: 'UTC' }) : '—'}</td>
                      <td className="py-1.5 pr-3">{a.etiquette}</td>
                      <td className="py-1.5 pr-3 text-right">{nf(a.score, 1)}</td>
                      {modifiable && (
                        <td className="py-1.5 text-right">
                          <form action={retirerAcheteursDeVague}>
                            <input type="hidden" name="vagueId" value={vague.id} />
                            <input type="hidden" name="id" value={a.id} />
                            <button type="submit" className="btn btn-discret text-xs">
                              Retirer
                            </button>
                          </form>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {nbDirectes > directes.length && (
              <p className="mt-2 text-xs text-encre-500">
                {nf(directes.length)} premières affichées sur {nf(nbDirectes)} (par score décroissant).
              </p>
            )}
            {modifiable && (
              <form action={retirerAcheteursDeVague} className="mt-3">
                <input type="hidden" name="vagueId" value={vague.id} />
                <button type="submit" className="btn btn-discret text-sm">
                  Retirer les {nf(nbDirectes)} adresses de la vague
                </button>
              </form>
            )}
          </>
        )}
      </Carte>

      {modifiable && (
        <form action={supprimerVague} className="flex justify-end">
          <input type="hidden" name="id" value={vague.id} />
          <button type="submit" className="btn btn-discret text-sm text-rubis-700">
            Supprimer la vague (ses rues redeviennent « à traiter »)
          </button>
        </form>
      )}
    </div>
  );
}
