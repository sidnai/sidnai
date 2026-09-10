'use server';

import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/auth/password';
import { createSession, destroySession } from '@/lib/auth/session';
import { audit } from '@/lib/server/audit';

const schema = z.object({
  email: z.string().email("Adresse e-mail invalide."),
  password: z.string().min(1, 'Mot de passe requis.'),
});

export interface ConnexionState {
  erreur?: string;
}

export async function seConnecter(_prev: ConnexionState, formData: FormData): Promise<ConnexionState> {
  const parsed = schema.safeParse({
    email: String(formData.get('email') ?? '').trim().toLowerCase(),
    password: String(formData.get('password') ?? ''),
  });

  if (!parsed.success) {
    return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  const valid = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false;

  // Message identique dans les deux cas : on n'indique pas si le compte existe.
  if (!user || !valid || !user.active) {
    await audit({
      userId: user?.id ?? null,
      action: 'CONNEXION_ECHOUEE',
      entity: 'User',
      entityId: user?.id ?? null,
      reason: parsed.data.email,
    });
    return { erreur: 'Identifiants incorrects.' };
  }

  const headerList = await headers();
  await createSession(user.id, {
    userAgent: headerList.get('user-agent'),
    ipAddress: headerList.get('x-forwarded-for'),
  });
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ userId: user.id, action: 'CONNEXION', entity: 'User', entityId: user.id });

  redirect('/');
}

export async function seDeconnecter(): Promise<void> {
  await destroySession();
  redirect('/connexion');
}
