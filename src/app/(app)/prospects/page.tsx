import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Carte, Vide } from '@/components/ui';
import { changerStatutProspect } from './actions';

export const metadata = { title: 'Demandes entrantes — CRM Rapide Chauffage' };

const STATUTS = [
  ['NOUVEAU', 'Nouveau'],
  ['RAPPELE', 'Rappelé'],
  ['QUALIFIE', 'Qualifié'],
  ['SIGNE', 'Signé'],
  ['NON_ELIGIBLE', 'Non éligible'],
  ['OPPOSITION', 'Opposition (effacer)'],
] as const;

const CHAUFFAGE: Record<string, string> = {
  CHAUDIERE_FIOUL: 'Fioul',
  CHAUDIERE_GAZ: 'Gaz',
  ELECTRIQUE: 'Électrique',
  CHAUDIERE_BOIS: 'Bois',
  POMPE_A_CHALEUR: 'PAC',
  AUTRE: 'Autre',
  AUCUN: '—',
};

export default async function PageProspects() {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const prospects = await prisma.prospect.findMany({ orderBy: { createdAt: 'desc' }, take: 300 });
  const nouveaux = prospects.filter((p) => p.status === 'NOUVEAU').length;

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-encre-900">Demandes entrantes</h1>
          <p className="text-sm text-encre-500">
            Simulateur d’éligibilité (QR code des courriers) · {nouveaux} à rappeler
          </p>
        </div>
        <a href="/api/prospects/retours" className="btn btn-secondaire text-sm">
          Exporter les retours (bilan de campagne)
        </a>
      </header>

      {prospects.length === 0 ? (
        <Vide titre="Aucune demande" texte="Les demandes du simulateur public /eligibilite apparaîtront ici." />
      ) : (
        prospects.map((p) => (
          <Carte
            key={p.id}
            titre={`${p.nom} · ${p.telephone}`}
            action={<span className="text-xs text-encre-500">{p.createdAt.toLocaleString('fr-FR')}</span>}
          >
            <p className="text-sm text-encre-700">
              {p.codePostal} · {p.peopleCount} pers. · profil estimé <strong>{p.profilEstime}</strong> ·{' '}
              {CHAUFFAGE[p.existingHeating]} · {p.maison ? 'maison' : 'appartement'} ·{' '}
              {p.proprietaireOccupant ? 'propriétaire occupant' : 'non occupant'}
              {p.email ? ` · ${p.email}` : ''}
              {p.codeZone ? ` · zone ${p.codeZone}` : ''}
            </p>
            <p className="mt-1 text-xs text-encre-500">
              Profil déclaratif : à confirmer sur l’avis d’imposition avant toute annonce d’aide.
            </p>
            <form action={changerStatutProspect} className="mt-3 flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={p.id} />
              <select name="status" defaultValue={p.status} className="champ w-auto">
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
          </Carte>
        ))
      )}
    </div>
  );
}
