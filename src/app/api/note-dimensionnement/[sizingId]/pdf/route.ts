import { NextResponse } from 'next/server';
import { createElement } from 'react';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { opportunityScope } from '@/lib/auth/rbac';
import { getCrmSettings } from '@/lib/server/settings';
import { NoteDimensionnementPdf, type DonneesNotePdf } from '@/lib/pdf/note-dimensionnement';
import { audit } from '@/lib/server/audit';
import { chargerLogo } from '@/lib/pdf/logo';
import { assainirPourPdf } from '@/lib/pdf/texte';

const LIBELLE_EMETTEURS: Record<string, string> = {
  RADIATEURS_HAUTE_TEMPERATURE: 'radiateurs haute température',
  RADIATEURS_BASSE_TEMPERATURE: 'radiateurs basse température',
  PLANCHER_CHAUFFANT: 'plancher chauffant',
  VENTILO_CONVECTEURS: 'ventilo-convecteurs',
  MIXTE: 'émetteurs mixtes',
  AUCUN: 'aucun',
};

interface Hypotheses {
  heatedAreaM2?: number | null;
  volumeM3?: number | null;
  coefficientMilli?: number | null;
  coefficientValidated?: boolean;
  indoorSetpointC?: number | null;
  baseTempDeciC?: number | null;
  baseTempSource?: string | null;
  baseTempValidated?: boolean;
  deltaTK?: number | null;
  flowTempC?: number | null;
  emitterType?: string | null;
  powerSupply?: string | null;
  safetyMarginBps?: number;
}

export async function GET(_request: Request, { params }: { params: Promise<{ sizingId: string }> }) {
  const user = await getSessionUser();
  if (!user) return new NextResponse('Non authentifié', { status: 401 });

  const { sizingId } = await params;
  const settings = await getCrmSettings();
  const scope = opportunityScope(user.role, user.id, settings.enforceOwnerScope);

  const sizing = await prisma.sizingCalculation.findFirst({
    where: { id: sizingId, opportunity: scope },
    include: {
      results: { orderBy: { position: 'asc' } },
      opportunity: {
        include: { customer: true, property: { include: { electrical: true } } },
      },
    },
  });
  if (!sizing) return new NextResponse('Introuvable', { status: 404 });

  const opportunite = sizing.opportunity;
  const h = (sizing.assumptions ?? {}) as Hypotheses;
  // Aucune référence n'est portée sur la note tant que le moteur n'en a pas
  // validé une : la note ne doit jamais présenter une machine que le calcul
  // n'a pas permis de retenir.
  const retenu = sizing.status === 'CONFORME'
    ? (sizing.results.find((r) => r.status === 'CONFORME') ?? null)
    : null;

  const produit = retenu?.proposedProductId
    ? await prisma.product.findUnique({ where: { id: retenu.proposedProductId } })
    : null;

  const valideur = sizing.validatedById
    ? await prisma.user.findUnique({ where: { id: sizing.validatedById } })
    : null;

  const alertes = (sizing.warnings as Array<{ level: string; message: string }> | null) ?? [];

  const donnees: DonneesNotePdf = {
    reference: opportunite.reference,
    editeeLe: sizing.computedAt.toISOString(),
    logo: await chargerLogo(settings.company.logoPath),
    entreprise: {
      name: settings.company.name,
      address: settings.company.address,
      siret: settings.company.siret,
      rgeLabel: settings.company.rgeLabel,
    },
    beneficiaire: {
      nom: `${opportunite.customer.firstName} ${opportunite.customer.lastName}`,
      adresse: opportunite.customer.addressLine1,
      codePostal: opportunite.customer.postalCode,
      ville: opportunite.customer.city,
    },
    chantier: {
      adresse: opportunite.property.addressLine1,
      codePostal: opportunite.property.postalCode,
      ville: opportunite.property.city,
    },
    surfaceChauffeeM2: h.heatedAreaM2 ?? null,
    emetteurs: h.emitterType ? (LIBELLE_EMETTEURS[h.emitterType] ?? h.emitterType) : null,
    consigneC: h.indoorSetpointC ?? null,
    baseTempC: h.baseTempDeciC != null ? h.baseTempDeciC / 10 : null,
    baseTempSource: h.baseTempSource ?? null,
    baseTempValidee: h.baseTempValidated ?? false,
    departC: h.flowTempC ?? null,
    methode: sizing.method,
    coefficient: h.coefficientMilli != null ? h.coefficientMilli / 1000 : null,
    coefficientValide: h.coefficientValidated ?? false,
    volumeM3: h.volumeM3 ?? null,
    deltaTK: h.deltaTK ?? null,
    deperditionsW: sizing.heatLossW,
    margeBps: h.safetyMarginBps ?? 0,
    puissanceRequiseW: sizing.requiredPowerW,
    machine: produit
      ? {
          marque: produit.brand,
          gamme: produit.range,
          modele: produit.model,
          reference: produit.commercialRef,
          alimentation:
            produit.powerSupply === 'TRIPHASE'
              ? 'Triphasé 400 V'
              : produit.powerSupply === 'MONOPHASE'
                ? 'Monophasé 230 V'
                : null,
          puissanceNominaleW: produit.heatingPowerW,
          puissanceDisponibleW: retenu?.availablePowerW ?? null,
          baseComparaison:
            retenu?.availablePowerW != null
              ? 'Puissance disponible documentée aux conditions retenues'
              : 'Puissance nominale du modèle — VALIDATION TECHNIQUE REQUISE',
        }
      : null,
    // L'Etas dépend de l'application (35 °C ou 55 °C) et de la documentation
    // constructeur : aucune valeur n'est inventée ici.
    etasMention:
      "Etas appropriée (35 °C ou 55 °C selon application) : PARAMÉTRAGE / VALIDATION REQUIS — à renseigner depuis la documentation constructeur.",
    statut: sizing.status,
    alertes: alertes.filter((a) => a.level !== 'INFO').map((a) => a.message),
    valideur: valideur
      ? {
          nom: `${valideur.firstName} ${valideur.lastName}`,
          qualification: valideur.technicalApprovalLabel,
          date: (sizing.validatedAt ?? sizing.computedAt).toISOString(),
        }
      : null,
  };

  const element = createElement(NoteDimensionnementPdf, { d: assainirPourPdf(donnees) }) as React.ReactElement<DocumentProps>;
  const buffer = Buffer.from(await renderToBuffer(element));

  await audit({ userId: user.id, action: 'EXPORT_NOTE_DIMENSIONNEMENT', entity: 'SizingCalculation', entityId: sizingId });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="Note-dimensionnement-${opportunite.reference}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
