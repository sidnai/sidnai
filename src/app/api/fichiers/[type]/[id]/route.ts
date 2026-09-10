/**
 * Service de fichiers protégé.
 *
 * Aucun document sensible n'est exposé par une URL publique : chaque accès
 * est authentifié, vérifié contre le cloisonnement des dossiers, journalisé,
 * et le contenu est déchiffré à la volée depuis le stockage.
 */

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { can, opportunityScope } from '@/lib/auth/rbac';
import { getCrmSettings } from '@/lib/server/settings';
import { readStoredFile } from '@/lib/server/storage';
import { audit } from '@/lib/server/audit';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ type: string; id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return new NextResponse('Non authentifié', { status: 401 });

  const { type, id } = await params;
  const settings = await getCrmSettings();
  const scope = opportunityScope(user.role, user.id, settings.enforceOwnerScope);

  let storageKey: string | null = null;
  let mimeType = 'application/octet-stream';
  let fileName = 'fichier';

  if (type === 'photo') {
    const photo = await prisma.photo.findFirst({
      where: { id, visit: { opportunity: scope } },
    });
    if (!photo) return new NextResponse('Introuvable', { status: 404 });
    storageKey = photo.storageKey;
    mimeType = photo.mimeType;
    fileName = `photo-${photo.category.toLowerCase()}.jpg`;
  } else if (type === 'document') {
    if (!can(user.role, 'document:read')) return new NextResponse('Accès refusé', { status: 403 });
    const document = await prisma.document.findFirst({
      where: {
        id,
        OR: [{ opportunity: scope }, { opportunityId: null, customer: { ownerId: user.id } }],
      },
    });
    if (!document?.storageKey) return new NextResponse('Introuvable', { status: 404 });
    storageKey = document.storageKey;
    mimeType = document.mimeType ?? 'application/octet-stream';
    fileName = document.fileName ?? 'document';
  } else if (type === 'signature') {
    const signature = await prisma.signature.findFirst({
      where: { id, version: { quote: { opportunity: scope } } },
    });
    if (!signature?.signatureImageKey) return new NextResponse('Introuvable', { status: 404 });
    storageKey = signature.signatureImageKey;
    mimeType = 'image/png';
    fileName = 'signature.png';
  } else {
    return new NextResponse('Type de fichier inconnu', { status: 400 });
  }

  const buffer = await readStoredFile(storageKey);
  await audit({ userId: user.id, action: 'CONSULTATION_FICHIER', entity: type, entityId: id });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': `inline; filename="${fileName}"`,
      // Ces contenus ne doivent jamais être mis en cache par un intermédiaire.
      'Cache-Control': 'private, no-store, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
