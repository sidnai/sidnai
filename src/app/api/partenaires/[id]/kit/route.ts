import { NextResponse } from 'next/server';
import { createElement } from 'react';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { loadSettings, settingString } from '@/lib/server/settings';
import { baseQrPourImpression } from '@/lib/server/origine';
import { ouACompleter, texteKit, urlPartenaire } from '@/lib/prospection/partenaires';
import { chargerLogo } from '@/lib/pdf/logo';
import { assainirPourPdf } from '@/lib/pdf/texte';
import { KitPartenairePdf, type DonneesKitPdf } from '@/lib/pdf/kit-partenaire';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new NextResponse('Non authentifié', { status: 401 });
  if (!can(user.role, 'prospect:manage')) return new NextResponse('Accès refusé', { status: 403 });

  const { id } = await params;
  const partenaire = await prisma.partenaire.findUnique({ where: { id } });
  if (!partenaire) return new NextResponse('Introuvable', { status: 404 });

  const settings = await loadSettings();
  const qrBase = await baseQrPourImpression();
  if (qrBase.erreur !== null) {
    return new NextResponse(qrBase.erreur, { status: 409, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }
  const base = qrBase.base;
  const lien = urlPartenaire(base, partenaire.code);
  const qr = await QRCode.toBuffer(lien, { type: 'png', margin: 1, width: 480, errorCorrectionLevel: 'M' });
  const textes = texteKit(partenaire.type);
  const raison = settingString(settings, 'COMPANY_NAME') ?? 'Groupe FOURIER';

  const donnees: DonneesKitPdf = {
    logo: await chargerLogo(settingString(settings, 'COMPANY_LOGO_PATH')),
    qr,
    lien,
    titre: textes.titre,
    sousTitre: textes.sousTitre,
    etapes: textes.etapes,
    mentions: textes.mentions,
    partenaire: textes.afficherPartenaire ? partenaire.nom : null,
    entreprise: {
      raison,
      raisonSociale: ouACompleter(settingString(settings, 'COMPANY_NAME')),
      siret: ouACompleter(settingString(settings, 'COMPANY_SIRET')),
      rge: ouACompleter(settingString(settings, 'COMPANY_RGE_LABEL')),
      telephone: settingString(settings, 'COMPANY_PHONE'),
    },
  };

  const element = createElement(KitPartenairePdf, { d: assainirPourPdf(donnees) }) as React.ReactElement<DocumentProps>;
  const buffer = Buffer.from(await renderToBuffer(element));

  await audit({
    userId: user.id,
    action: 'EXPORT_KIT_PARTENAIRE',
    entity: 'Partenaire',
    entityId: partenaire.id,
    after: { code: partenaire.code, lien },
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="Kit-partenaire-${partenaire.code}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
