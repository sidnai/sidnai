'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';

const schema = z.object({
  id: z.string().min(1),
  status: z.enum(['NOUVEAU', 'RAPPELE', 'QUALIFIE', 'SIGNE', 'NON_ELIGIBLE', 'OPPOSITION']),
});

export async function changerStatutProspect(formData: FormData): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  const { id, status } = schema.parse(Object.fromEntries(formData));
  const avant = await prisma.prospect.findUniqueOrThrow({ where: { id }, select: { status: true } });

  // Opposition : on efface immédiatement les coordonnées, on garde la trace
  // statistique (code zone, statut) pour le bilan de campagne.
  const data =
    status === 'OPPOSITION'
      ? { status, nom: '—', telephone: '—', email: null, notes: null }
      : { status };
  await prisma.prospect.update({ where: { id }, data });
  await audit({
    userId: user.id,
    action: 'PROSPECT_STATUT',
    entity: 'Prospect',
    entityId: id,
    before: avant,
    after: { status },
  });
  revalidatePath('/prospects');
}
