import 'server-only';
import { prisma } from '@/lib/db';
import { normaliserCode } from '@/lib/prospection/partenaires';

/** Partenaire ACTIF correspondant au code ?p=, ou null. */
export async function partenaireActifParCode(brut: string | null | undefined) {
  const code = normaliserCode(brut);
  if (!code) return null;
  return prisma.partenaire.findFirst({
    where: { code, actif: true },
    select: { id: true, code: true, nom: true, type: true },
  });
}
