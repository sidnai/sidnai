import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Carte, LigneInfo } from '@/components/ui';
import { LIBELLE_TYPE, statsParPartenaire, urlPartenaire } from '@/lib/prospection/partenaires';
import { basculerActivationPartenaire, modifierPartenaire } from '../actions';
import { ChampsPartenaire } from '../champs';
import { AvertissementConvention, Message, RetourListe, baseSimulateur } from '../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fiche partenaire — CRM Groupe FOURIER' };

export default async function PagePartenaire({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ message?: string }>;
}) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const [{ id }, { message }] = await Promise.all([params, searchParams]);

  const partenaire = await prisma.partenaire.findUnique({ where: { id } });
  if (!partenaire) notFound();

  const [groupes, client] = await Promise.all([
    prisma.prospect.groupBy({ by: ['partenaireId', 'status'], where: { partenaireId: id }, _count: { _all: true } }),
    partenaire.customerId
      ? prisma.customer.findUnique({
          where: { id: partenaire.customerId },
          select: { firstName: true, lastName: true, postalCode: true, city: true },
        })
      : Promise.resolve(null),
  ]);
  const stats = statsParPartenaire(
    groupes.map((g) => ({ partenaireId: g.partenaireId, status: g.status, nombre: g._count._all })),
  ).get(id) ?? { demandes: 0, qualifiees: 0, signees: 0 };

  const lien = urlPartenaire(await baseSimulateur(), partenaire.code);
  const qr = await QRCode.toDataURL(lien, { margin: 1, width: 240, errorCorrectionLevel: 'M' });

  return (
    <div className="space-y-5">
      <RetourListe />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-encre-900">{partenaire.nom}</h1>
          <p className="text-sm text-encre-500">
            {LIBELLE_TYPE[partenaire.type]} · code <span className="font-mono font-semibold">{partenaire.code}</span> ·{' '}
            {partenaire.actif ? (
              <span className="badge badge-succes">Actif</span>
            ) : (
              <span className="badge badge-neutre">Inactif</span>
            )}
          </p>
        </div>
        <form action={basculerActivationPartenaire}>
          <input type="hidden" name="id" value={partenaire.id} />
          <button type="submit" className="btn btn-secondaire text-sm">
            {partenaire.actif ? 'Désactiver' : 'Réactiver'}
          </button>
        </form>
      </header>

      <Message texte={message} />
      {!partenaire.conventionSigneeLe && <AvertissementConvention />}
      {!partenaire.actif && (
        <div className="alerte alerte-attention">
          Partenaire inactif : son lien affiche le simulateur sans bandeau et les demandes ne lui sont plus rattachées.
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <Carte titre="Lien et QR code">
          <div className="flex flex-col items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code vers ${lien}`} width={200} height={200} className="rounded-lg border border-encre-100" />
            <a href={lien} className="break-all text-center font-mono text-sm text-encre-700 underline" data-testid="lien-partenaire">
              {lien}
            </a>
            <a href={`/api/partenaires/${partenaire.id}/kit`} className="btn btn-principal text-sm" data-testid="kit-pdf">
              Kit partenaire (PDF)
            </a>
            <p className="text-center text-xs text-encre-500">
              À remettre au partenaire : c’est lui qui informe ses contacts. Le foyer fait lui-même la démarche.
            </p>
          </div>
        </Carte>

        <Carte titre="Résultats (agrégés)">
          <LigneInfo label="Demandes" valeur={stats.demandes} />
          <LigneInfo label="Qualifiées (dont signées)" valeur={stats.qualifiees} />
          <LigneInfo label="Signées" valeur={stats.signees} />
          {client && (
            <LigneInfo
              label="Client parrain"
              valeur={`${client.firstName} ${client.lastName} · ${client.postalCode} ${client.city}`}
            />
          )}
          <p className="mt-3 text-xs text-encre-500">
            Seuls ces chiffres peuvent être communiqués au partenaire, jamais l’identité des foyers.
          </p>
        </Carte>
      </div>

      <Carte titre="Coordonnées et convention">
        <form action={modifierPartenaire} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={partenaire.id} />
          <ChampsPartenaire p={partenaire} />
          <div>
            <button type="submit" className="btn btn-principal text-sm">
              Enregistrer
            </button>
          </div>
        </form>
      </Carte>
    </div>
  );
}
