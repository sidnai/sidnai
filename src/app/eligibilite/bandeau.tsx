import type { TypePartenaire } from '@prisma/client';
import { texteBandeau } from '@/lib/prospection/partenaires';

/**
 * Bandeau « En partenariat avec … ». Pas de marque blanche : Groupe FOURIER
 * reste identifié comme l'entreprise qui rappelle, et le partenaire ne reçoit
 * pas les coordonnées du foyer.
 *
 * Le nom n'est affiché que si le kit du type l'autorise (texteKit) : jamais
 * pour un client parrain (le lien peut circuler) ni pour une collectivité
 * (« Information relayée localement »). Voir texteBandeau.
 */
export function BandeauPartenaire({ nom, type, raison }: { nom: string | null; type: TypePartenaire; raison: string }) {
  const t = texteBandeau(type, nom ?? '', raison);
  return (
    <div className="mb-4 rounded-xl border border-encre-100 bg-white px-4 py-3 text-center" data-testid="bandeau-partenaire">
      <p className="text-sm font-semibold text-encre-900">{t.titre}</p>
      <p className="mt-1 text-xs text-encre-500">{t.detail}</p>
    </div>
  );
}
