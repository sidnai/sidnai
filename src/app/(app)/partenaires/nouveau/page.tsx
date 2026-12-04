import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan, opportunityScope } from '@/lib/auth/rbac';
import { getCrmSettings } from '@/lib/server/settings';
import { Carte } from '@/components/ui';
import { LIBELLE_TYPE, STATUTS_OPPORTUNITE_SIGNES, TYPES_PARTENAIRE } from '@/lib/prospection/partenaires';
import { creerParrainage, creerPartenaire } from '../actions';
import { ChampsPartenaire } from '../champs';
import { AvertissementConvention, Message, RetourListe } from '../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Nouveau partenaire — CRM Groupe FOURIER' };

export default async function PageNouveauPartenaire({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; q?: string }>;
}) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const { message, q: brut } = await searchParams;
  const q = brut?.trim().slice(0, 80) ?? '';

  let clients: Array<{ id: string; firstName: string; lastName: string; postalCode: string; city: string }> = [];
  let dejaParrains = new Map<string, { id: string; code: string }>();
  if (q.length >= 2) {
    const settings = await getCrmSettings();
    clients = await prisma.customer.findMany({
      where: {
        archivedAt: null,
        OR: [
          { lastName: { contains: q, mode: 'insensitive' } },
          { firstName: { contains: q, mode: 'insensitive' } },
        ],
        opportunities: {
          some: {
            status: { in: [...STATUTS_OPPORTUNITE_SIGNES] },
            ...opportunityScope(user.role, user.id, settings.enforceOwnerScope),
          },
        },
      },
      select: { id: true, firstName: true, lastName: true, postalCode: true, city: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      take: 20,
    });
    const parrains = clients.length
      ? await prisma.partenaire.findMany({
          where: { type: 'CLIENT_PARRAIN', customerId: { in: clients.map((c) => c.id) } },
          select: { id: true, code: true, customerId: true },
        })
      : [];
    dejaParrains = new Map(parrains.map((p) => [p.customerId!, { id: p.id, code: p.code }]));
  }

  return (
    <div className="space-y-5">
      <RetourListe />
      <h1 className="text-xl font-bold text-encre-900">Nouveau partenaire</h1>
      <Message texte={message} />

      <Carte titre="Apporteur ou prescripteur">
        <form action={creerPartenaire} className="grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="etiquette">Type *</span>
            <select name="type" required className="champ" defaultValue="">
              <option value="" disabled>
                Choisir…
              </option>
              {TYPES_PARTENAIRE.filter((t) => t !== 'CLIENT_PARRAIN').map((t) => (
                <option key={t} value={t}>
                  {LIBELLE_TYPE[t]}
                </option>
              ))}
            </select>
          </label>
          <ChampsPartenaire />
          <div className="sm:col-span-2">
            <AvertissementConvention />
          </div>
          <p className="text-xs text-encre-500 sm:col-span-2">
            Le code du lien est généré automatiquement (6 caractères, sans 0, O, 1, I ni L).
          </p>
          <div>
            <button type="submit" className="btn btn-principal text-sm">
              Créer le partenaire
            </button>
          </div>
        </form>
      </Carte>

      <Carte titre="Créer un code de parrainage pour un client">
        <p className="mb-3 text-sm text-encre-600">
          Réservé aux clients ayant au moins un dossier signé. Le client transmet lui-même son lien à ses proches ;
          son nom n’apparaît pas sur la page publique.
        </p>
        <form method="get" action="/partenaires/nouveau" className="flex flex-wrap items-end gap-2">
          <label className="block min-w-48 flex-1">
            <span className="etiquette">Nom du client</span>
            <input name="q" defaultValue={q} minLength={2} maxLength={80} className="champ" placeholder="ex. Martin" />
          </label>
          <button type="submit" className="btn btn-secondaire text-sm">
            Rechercher
          </button>
        </form>
        {q.length >= 2 && (
          <div className="mt-4 space-y-2">
            {clients.length === 0 ? (
              <p className="text-sm text-encre-500">Aucun client signé ne correspond à « {q} ».</p>
            ) : (
              clients.map((c) => {
                const deja = dejaParrains.get(c.id);
                return (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-encre-100 py-2">
                    <span className="text-sm">
                      <strong>
                        {c.lastName} {c.firstName}
                      </strong>{' '}
                      · {c.postalCode} {c.city}
                    </span>
                    {deja ? (
                      <a href={`/partenaires/${deja.id}`} className="btn btn-discret text-sm">
                        Code existant : {deja.code}
                      </a>
                    ) : (
                      <form action={creerParrainage}>
                        <input type="hidden" name="customerId" value={c.id} />
                        <button type="submit" className="btn btn-secondaire text-sm">
                          Créer le code de parrainage
                        </button>
                      </form>
                    )}
                  </div>
                );
              })
            )}
            {clients.length === 20 && <p className="text-xs text-encre-500">20 premiers résultats : affinez la recherche.</p>}
          </div>
        )}
      </Carte>
    </div>
  );
}
