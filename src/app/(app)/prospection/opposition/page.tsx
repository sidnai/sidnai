import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Carte } from '@/components/ui';
import { enregistrerOpposition } from '../actions';
import { EnTete, SousNavigation, nf } from '../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Liste d’opposition — CRM Rapide Chauffage' };

const MOTIFS = [
  ['COURRIER', 'Courrier reçu'],
  ['TELEPHONE', 'Appel téléphonique'],
  ['COURRIEL', 'Courriel'],
  ['SUR_PLACE', 'Demande sur place'],
  ['AUTRE', 'Autre'],
] as const;

export default async function PageOpposition({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const params = await searchParams;
  const retirees = typeof params.retirees === 'string' ? Number.parseInt(params.retirees, 10) : null;
  const message = typeof params.message === 'string' ? params.message : null;
  const total = await prisma.oppositionAdresse.count();

  return (
    <div className="space-y-5">
      <SousNavigation actif="/prospection/opposition" />
      <EnTete titre="Liste d’opposition" sousTitre={`${nf(total)} adresse(s) inscrite(s)`} />

      <p className="text-sm text-encre-700">
        RGPD art. 21 : toute personne peut s’opposer à la prospection ; on ne conserve que l’empreinte de son adresse,
        pour l’écarter de tout import et de tout envoi futur.
      </p>

      {retirees !== null && Number.isFinite(retirees) && (
        <div className="alerte alerte-info">
          Opposition enregistrée. {nf(retirees)} adresse(s) importée(s) supprimée(s) de la base.
          {retirees === 0 && ' Aucune adresse importée ne correspondait : l’empreinte bloquera les imports futurs.'}
        </div>
      )}
      {message && <div className="alerte alerte-info">{message}</div>}

      <Carte titre="Inscrire une adresse">
        <form action={enregistrerOpposition} className="space-y-3">
          <label className="block">
            <span className="etiquette">Adresse *</span>
            <input
              name="adresse"
              required
              minLength={5}
              maxLength={300}
              autoComplete="off"
              className="champ"
              placeholder="ex. 12 rue Jean Jaurès 59234 Lourches"
            />
            <span className="mt-1 block text-xs text-encre-500">
              Saisissez l’adresse telle qu’importée (numéro, voie, code postal, commune). Elle n’est pas enregistrée.
            </span>
          </label>
          <label className="block">
            <span className="etiquette">Origine de la demande</span>
            <select name="motif" className="champ w-auto" defaultValue="COURRIER">
              {MOTIFS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-principal text-sm">
            Inscrire sur la liste d’opposition
          </button>
        </form>
      </Carte>
    </div>
  );
}
