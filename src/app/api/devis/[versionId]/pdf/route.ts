/**
 * Sert le PDF d'une version de devis.
 *
 * Route AUTHENTIFIÉE et vérifiée : jamais d'URL publique devinable.
 * Le PDF d'une version signée est servi depuis le stockage chiffré (document
 * figé) ; sinon il est rendu à la volée depuis le snapshot.
 */

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { opportunityScope } from '@/lib/auth/rbac';
import { getCrmSettings } from '@/lib/server/settings';
import { readStoredFile } from '@/lib/server/storage';
import { rendreDevisPdf } from '@/lib/pdf/rendu';
import { audit } from '@/lib/server/audit';

export async function GET(_request: Request, { params }: { params: Promise<{ versionId: string }> }) {
  const user = await getSessionUser();
  if (!user) return new NextResponse('Non authentifié', { status: 401 });

  const { versionId } = await params;
  const settings = await getCrmSettings();
  const scope = opportunityScope(user.role, user.id, settings.enforceOwnerScope);

  const version = await prisma.quoteVersion.findFirst({
    where: { id: versionId, quote: { opportunity: scope } },
    include: {
      lines: true,
      quote: {
        include: {
          opportunity: {
            include: { customer: true, property: { include: { electrical: true } } },
          },
        },
      },
    },
  });

  if (!version) return new NextResponse('Devis introuvable', { status: 404 });

  const opportunite = version.quote.opportunity;
  const nomFichier = `Devis-${version.quote.number}-v${version.versionNumber}.pdf`;

  // Version signée : on renvoie l'exemplaire figé, jamais un nouveau rendu.
  if (version.locked && version.pdfStorageKey) {
    const buffer = await readStoredFile(version.pdfStorageKey);
    await audit({
      userId: user.id,
      action: 'CONSULTATION_DEVIS_SIGNE',
      entity: 'QuoteVersion',
      entityId: version.id,
    });
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${nomFichier}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  }

  const { buffer } = await rendreDevisPdf({
    version,
    numero: version.quote.number,
    client: opportunite.customer,
    chantier: {
      addressLine1: opportunite.property.addressLine1,
      postalCode: opportunite.property.postalCode,
      city: opportunite.property.city,
      pdl: opportunite.property.electrical?.pdlPrm ?? null,
    },
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${nomFichier}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
