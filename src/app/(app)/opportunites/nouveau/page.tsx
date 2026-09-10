import { creerOpportunite } from '../actions';
import { FormulaireClient } from '@/components/formulaire-client';

export const metadata = { title: 'Nouveau rendez-vous' };

export default function PageNouveau() {
  return (
    <div>
      <div className="sans-impression mb-5">
        <h1 className="text-xl font-bold text-encre-900">Nouveau rendez-vous</h1>
        <p className="mt-1 text-sm text-encre-500">
          Le strict nécessaire pour démarrer. Le reste se remplit au fil du rendez-vous.
        </p>
      </div>
      <FormulaireClient action={creerOpportunite} libelleBouton="Créer et continuer" />
    </div>
  );
}
