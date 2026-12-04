import type { ExistingHeating } from '@prisma/client';
import { NextResponse } from 'next/server';
import { createElement } from 'react';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import { getSessionUser } from '@/lib/auth/session';
import { trouverOpportunite, devisCourant } from '@/lib/server/opportunites';
import { getCrmSettings } from '@/lib/server/settings';
import { RapportVisitePdf, type DonneesRapportPdf } from '@/lib/pdf/rapport-visite';
import { PROFILE_META } from '@/lib/engines/aids';
import { audit } from '@/lib/server/audit';
import { chargerLogo } from '@/lib/pdf/logo';
import { assainirPourPdf } from '@/lib/pdf/texte';

const LIBELLE_PHOTO: Record<string, string> = {
  COMPTEUR_LINKY: 'Compteur Linky',
  TABLEAU_ELECTRIQUE: 'Tableau électrique',
  CHAUFFAGE_EXISTANT: 'Chauffage existant',
  CHAUDIERE_PAC_EXISTANTE: 'Chaudière / PAC existante',
  EMPLACEMENT_GROUPE_EXTERIEUR: 'Emplacement groupe extérieur',
  EMPLACEMENT_UNITE_INTERIEURE: 'Emplacement unité intérieure',
  BALLON_EXISTANT: 'Ballon existant',
  RACCORDEMENTS: 'Raccordements',
  FACADE: 'Façade',
  ACCES_CHANTIER: 'Accès chantier',
  AUTRE: 'Autre',
};

const LIBELLE_DOC: Record<string, string> = {
  PIECE_IDENTITE: "Pièce d'identité",
  AVIS_IMPOSITION: "Avis d'imposition",
  FICHE_PAIE: 'Fiche de paie',
  JUSTIFICATIF_DOMICILE: 'Justificatif de domicile',
  FACTURE_ENERGIE: "Facture d'énergie",
  DOCUMENT_AIDES: 'Documents aides',
  AUTRE: 'Autre',
};

const LIBELLE_EMETTEURS: Record<string, string> = {
  RADIATEURS_HAUTE_TEMPERATURE: 'radiateurs haute température',
  RADIATEURS_BASSE_TEMPERATURE: 'radiateurs basse température',
  PLANCHER_CHAUFFANT: 'plancher chauffant',
  VENTILO_CONVECTEURS: 'ventilo-convecteurs',
  MIXTE: 'émetteurs mixtes',
  AUCUN: 'aucun',
};

const LIBELLE_CHAUFFAGE: Record<ExistingHeating, string> = {
  CHAUDIERE_FIOUL: 'chaudière fioul',
  CHAUDIERE_GAZ: 'chaudière gaz',
  CHAUDIERE_GPL: 'chaudière GPL / propane',
  CHAUDIERE_CHARBON: 'chaudière charbon',
  CHAUDIERE_BOIS: 'chaudière bois',
  ELECTRIQUE: 'électrique',
  POMPE_A_CHALEUR: 'pompe à chaleur',
  AUTRE: 'autre',
  AUCUN: 'aucun',
};

const LIBELLE_ECS: Record<string, string> = {
  BALLON_ELECTRIQUE: 'ballon électrique',
  PRODUCTION_CHAUDIERE: 'production par la chaudière',
  BALLON_THERMODYNAMIQUE: 'ballon thermodynamique',
  AUTRE: 'autre',
  AUCUN: 'aucune',
};

const LIBELLE_SUPPORT: Record<string, string> = {
  DALLE_EXISTANTE: 'dalle existante',
  DALLE_A_CREER: 'dalle à créer',
  EQUERRES_MURALES: 'équerres murales',
  SUPPORTS_AU_SOL: 'supports au sol',
  AUTRE: 'autre',
};

const DOCS_ATTENDUS = ['PIECE_IDENTITE', 'AVIS_IMPOSITION', 'JUSTIFICATIF_DOMICILE', 'FACTURE_ENERGIE'];

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new NextResponse('Non authentifié', { status: 401 });

  const { id } = await params;
  const opportunite = await trouverOpportunite(id, user);
  if (!opportunite) return new NextResponse('Introuvable', { status: 404 });

  const settings = await getCrmSettings();
  const { quote, version } = devisCourant(opportunite);
  const sizing = opportunite.sizings[0] ?? null;
  const visite = opportunite.visit;
  const electrique = opportunite.property.electrical;
  const aide = opportunite.aidCalculations[0] ?? null;

  const snapshot = (version?.snapshot ?? {}) as {
    produits?: Array<{ commercialRef: string; heatingPowerW: number | null }>;
    config?: { selectedOptionCodes?: string[] };
  };

  const categoriesRecues = [...new Set(opportunite.documents.map((d) => d.category))];
  const manquants = DOCS_ATTENDUS.filter((c) => !categoriesRecues.includes(c as never));

  const alertes: string[] = [];
  if (sizing && sizing.status !== 'CONFORME') {
    alertes.push('VALIDATION TECHNIQUE REQUISE sur le dimensionnement : la référence doit être confirmée avant installation.');
  }
  if (!electrique?.pdlPrm) alertes.push('PDL / PRM non renseigné.');
  if (visite?.outdoorUnitSupport === 'DALLE_A_CREER') alertes.push('Dalle à créer pour le groupe extérieur.');
  if (manquants.length > 0) {
    alertes.push(`Pièces manquantes : ${manquants.map((c) => LIBELLE_DOC[c] ?? c).join(', ')}.`);
  }

  const comptesPhotos = Object.entries(
    (visite?.photos ?? []).reduce<Record<string, number>>((acc, photo) => {
      acc[photo.category] = (acc[photo.category] ?? 0) + 1;
      return acc;
    }, {}),
  ).map(([categorie, nombre]) => ({ categorie: LIBELLE_PHOTO[categorie] ?? categorie, nombre }));

  const donnees: DonneesRapportPdf = {
    reference: opportunite.reference,
    editeLe: new Date().toISOString(),
    logo: await chargerLogo(settings.company.logoPath),
    entreprise: settings.company.name,
    client: {
      nom: `${opportunite.customer.firstName} ${opportunite.customer.lastName}`,
      telephone: opportunite.customer.phone,
      email: opportunite.customer.email,
    },
    chantier: {
      adresse: opportunite.property.addressLine1,
      codePostal: opportunite.property.postalCode,
      ville: opportunite.property.city,
    },
    commercial: `${opportunite.owner.firstName} ${opportunite.owner.lastName}`,
    dateVisite: visite?.visitedAt.toISOString() ?? null,
    systeme:
      opportunite.systemType === 'AIR_EAU'
        ? 'PAC Air/Eau'
        : opportunite.systemType === 'AIR_AIR'
          ? 'PAC Air/Air'
          : null,
    references: (snapshot.produits ?? []).map(
      (p) => `${p.commercialRef}${p.heatingPowerW ? ` — ${p.heatingPowerW / 1000} kW` : ''}`,
    ),
    options: (version?.lines ?? []).filter((l) => l.kind === 'OPTION').map((l) => l.label),
    devis:
      quote && version
        ? {
            numero: quote.number,
            version: version.versionNumber,
            prixApresRemiseCents: version.priceAfterDiscountCents,
            mprCents: version.mprAmountCents,
            ceeCents: version.ceeAmountCents,
            resteAChargeCents: version.remainingCostCents,
            paiement: version.paymentMethod,
            signeLe: version.signature?.signedAt.toISOString() ?? null,
          }
        : null,
    profil: aide ? `${PROFILE_META[aide.profile].shortLabel} — ${PROFILE_META[aide.profile].label}` : null,
    dimensionnement: sizing
      ? { statut: sizing.status, deperditionsW: sizing.heatLossW, puissanceRequiseW: sizing.requiredPowerW }
      : null,
    electricite: {
      alimentation:
        electrique?.powerSupply === 'TRIPHASE'
          ? 'Triphasé'
          : electrique?.powerSupply === 'MONOPHASE'
            ? 'Monophasé'
            : null,
      puissanceKva: electrique?.subscribedPowerKva ?? null,
      pdl: electrique?.pdlPrm ?? null,
      linky: electrique?.linkyMeter === null || electrique?.linkyMeter === undefined ? '—' : electrique.linkyMeter ? 'Oui' : 'Non',
      serie: electrique?.meterSerialNumber ?? null,
    },
    existant: {
      chauffage: opportunite.property.existingHeating ? (LIBELLE_CHAUFFAGE[opportunite.property.existingHeating] ?? null) : null,
      emetteurs: opportunite.property.emitterType ? (LIBELLE_EMETTEURS[opportunite.property.emitterType] ?? null) : null,
      ecs: opportunite.property.domesticHotWater ? (LIBELLE_ECS[opportunite.property.domesticHotWater] ?? null) : null,
    },
    groupeExterieur: {
      emplacement: visite?.outdoorUnitLocation ?? null,
      support: visite?.outdoorUnitSupport ? (LIBELLE_SUPPORT[visite.outdoorUnitSupport] ?? null) : null,
      dalleACreer: visite?.outdoorUnitSupport === 'DALLE_A_CREER' ? 'Oui' : 'Non',
      precisions: visite?.outdoorUnitSupportNote ?? null,
    },
    contraintes: visite?.accessConstraints ?? null,
    liaisons: visite?.pipeRoutingNotes ?? null,
    commentaires: visite?.comments ?? null,
    photos: comptesPhotos,
    documentsRecus: categoriesRecues.map((c) => LIBELLE_DOC[c] ?? c),
    documentsManquants: manquants.map((c) => LIBELLE_DOC[c] ?? c),
    dateInstallation: opportunite.provisionalInstallDate?.toISOString() ?? null,
    alertes,
  };

  const element = createElement(RapportVisitePdf, { d: assainirPourPdf(donnees) }) as React.ReactElement<DocumentProps>;
  const buffer = Buffer.from(await renderToBuffer(element));

  await audit({ userId: user.id, action: 'EXPORT_RAPPORT_VISITE', entity: 'Opportunity', entityId: id });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="Rapport-visite-${opportunite.reference}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
