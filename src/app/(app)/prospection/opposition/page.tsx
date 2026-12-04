import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { Carte } from '@/components/ui';
import { FormulaireOpposition } from './formulaire';
import { EnTete, SousNavigation, nf } from '../commun';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Liste d’opposition — CRM Groupe FOURIER' };

export default async function PageOpposition({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const params = await searchParams;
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

      {message && <div className="alerte alerte-info">{message}</div>}

      <Carte titre="Inscrire une adresse">
        <FormulaireOpposition />
      </Carte>
    </div>
  );
}
