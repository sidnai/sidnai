/**
 * Crée une session de développement et affiche le cookie correspondant.
 * Réservé aux tests locaux :  npx tsx scripts/session-dev.mts <email>
 */
import 'dotenv/config';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { SignJWT } from 'jose';

const prisma = new PrismaClient();
const email = process.argv[2] ?? 'commercial@rapide-chauffage.fr';
const user = await prisma.user.findUniqueOrThrow({ where: { email } });
const token = randomBytes(32).toString('base64url');
const expiresAt = new Date(Date.now() + 3_600_000);
await prisma.session.create({
  data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt },
});
const jwt = await new SignJWT({ sub: user.id, tok: token })
  .setProtectedHeader({ alg: 'HS256' })
  .setIssuedAt()
  .setExpirationTime(expiresAt)
  .sign(new TextEncoder().encode(process.env.AUTH_SECRET!));
process.stdout.write(jwt);
await prisma.$disconnect();
