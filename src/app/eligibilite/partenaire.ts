import 'server-only';
import { prisma } from '@/lib/db';
import { normaliserCode, texteKit } from '@/lib/prospection/partenaires';

/**
 * Partenaire ACTIF correspondant au code ?p=, ou null. Le nom n'est renvoyé
 * que si le kit du type autorise à l'afficher (texteKit().afficherPartenaire) :
 * ni le nom d'un client parrain ni celui d'une collectivité n'atteignent une
 * page publique, même dans les données transmises au navigateur.
 */
export async function partenaireActifParCode(brut: string | null | undefined) {
  const code = normaliserCode(brut);
  if (!code) return null;
  const p = await prisma.partenaire.findFirst({
    where: { code, actif: true },
    select: { id: true, code: true, nom: true, type: true },
  });
  if (!p) return null;
  return { ...p, nom: texteKit(p.type).afficherPartenaire ? p.nom : null };
}
