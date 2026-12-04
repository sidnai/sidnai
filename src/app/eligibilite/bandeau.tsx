import type { TypePartenaire } from '@prisma/client';

/**
 * Bandeau « En partenariat avec … ». Pas de marque blanche : Groupe FOURIER
 * reste identifié comme l'entreprise qui rappelle, et le partenaire ne reçoit
 * pas les coordonnées du foyer.
 *
 * Pour un code de parrainage, le nom du client parrain n'est jamais affiché
 * publiquement (le lien peut circuler) : on indique seulement la recommandation.
 */
export function BandeauPartenaire({ nom, type, raison }: { nom: string; type: TypePartenaire; raison: string }) {
  const parrainage = type === 'CLIENT_PARRAIN';
  return (
    <div className="mb-4 rounded-xl border border-encre-100 bg-white px-4 py-3 text-center" data-testid="bandeau-partenaire">
      <p className="text-sm font-semibold text-encre-900">
        {parrainage ? `Sur recommandation d’un client de ${raison}` : `En partenariat avec ${nom}`}
      </p>
      <p className="mt-1 text-xs text-encre-500">
        Le service et le rappel sont assurés par {raison}.{' '}
        {parrainage
          ? 'La personne qui vous a recommandé ne reçoit pas vos coordonnées.'
          : `${nom} ne reçoit pas vos coordonnées : seules des statistiques globales (nombre de demandes) lui sont communiquées.`}
      </p>
    </div>
  );
}
