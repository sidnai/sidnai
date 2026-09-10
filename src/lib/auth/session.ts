/**
 * Sessions authentifiées.
 *
 * Double sécurité : un jeton signé (JWT via `jose`) déposé dans un cookie
 * httpOnly + un enregistrement `Session` en base dont on stocke uniquement
 * l'empreinte SHA-256. Une session peut donc être révoquée côté serveur, et
 * un jeton volé ne suffit pas si la session a été révoquée.
 */

import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SignJWT, jwtVerify } from 'jose';
import { prisma } from '@/lib/db';
import type { Role } from '@prisma/client';

const COOKIE_NAME = 'rc_session';
const SESSION_DURATION_MS = 12 * 60 * 60 * 1000; // 12 h : une journée de terrain

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('AUTH_SECRET manquant ou trop court (48 octets recommandés).');
  }
  return new TextEncoder().encode(secret);
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface SessionUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  canSignSizingNote: boolean;
}

export async function createSession(
  userId: string,
  meta: { userAgent?: string | null; ipAddress?: string | null } = {},
): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
    },
  });

  const jwt = await new SignJWT({ sub: userId, tok: token })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(secretKey());

  const store = await cookies();
  store.set(COOKIE_NAME, jwt, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

/** Lit la session courante, ou null. Ne lève jamais. */
export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const store = await cookies();
    const jwt = store.get(COOKIE_NAME)?.value;
    if (!jwt) return null;

    const { payload } = await jwtVerify(jwt, secretKey());
    const token = typeof payload.tok === 'string' ? payload.tok : null;
    if (!token) return null;

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
    if (!session.user.active) return null;

    return {
      id: session.user.id,
      email: session.user.email,
      firstName: session.user.firstName,
      lastName: session.user.lastName,
      role: session.user.role,
      canSignSizingNote: session.user.canSignSizingNote,
    };
  } catch {
    return null;
  }
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const jwt = store.get(COOKIE_NAME)?.value;
  if (jwt) {
    try {
      const { payload } = await jwtVerify(jwt, secretKey());
      if (typeof payload.tok === 'string') {
        await prisma.session.updateMany({
          where: { tokenHash: hashToken(payload.tok) },
          data: { revokedAt: new Date() },
        });
      }
    } catch {
      // Jeton illisible : on se contente de supprimer le cookie.
    }
  }
  store.delete(COOKIE_NAME);
}

/** Purge les sessions expirées (à appeler périodiquement). */
export async function purgeExpiredSessions(): Promise<number> {
  const result = await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  return result.count;
}

/**
 * Exige une session valide.
 *
 * Indispensable dans les pages ET les layouts : Next.js rend les deux en
 * parallèle, la redirection d'un layout n'empêche donc pas le rendu de la
 * page. Chaque page protégée appelle donc ce garde explicitement.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  return user;
}
