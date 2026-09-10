/**
 * Rendu PDF côté serveur.
 *
 * Toutes les données proviennent du SNAPSHOT de la version de devis : un
 * document régénéré plus tard est strictement identique à l'original, même si
 * les barèmes ont changé entre-temps.
 */

import { createElement } from 'react';
import type React from 'react';
import { createHash } from 'node:crypto';
import { renderToBuffer, type DocumentProps } from '@react-pdf/renderer';
import type { Prisma, QuoteVersion, QuoteLine } from '@prisma/client';
import { DevisPdf, type DonneesDevisPdf } from './devis';
import { chargerLogo } from './logo';
import { assainirPourPdf } from './texte';
import { PROFILE_META } from '@/lib/engines/aids';

interface SnapshotDevis {
  entreprise?: DonneesDevisPdf['entreprise'];
  remise?: { label?: string } | null;
  profil?: string | null;
  produits?: DonneesDevisPdf['produits'];
  textes?: Record<string, string>;
  parametres?: {
    cashPaymentLimitCents?: number;
    warranty10yEnabled?: boolean;
    vatRateBps?: number | null;
  };
  dimensionnement?: { status?: string; heatLossW?: number | null; requiredPowerW?: number | null } | null;
  alertes?: Array<{ level: string; message: string }>;
}

const CIVILITES: Record<string, string> = { M: 'Monsieur', MME: 'Madame', M_ET_MME: 'Monsieur et Madame' };

export interface ContexteDevisPdf {
  version: QuoteVersion & { lines: QuoteLine[] };
  numero: string;
  client: {
    civility: string;
    firstName: string;
    lastName: string;
    addressLine1: string;
    postalCode: string;
    city: string;
    phone: string;
    email: string | null;
  };
  chantier: { addressLine1: string; postalCode: string; city: string; pdl: string | null };
}

export function construireDonneesDevis(
  contexte: ContexteDevisPdf,
  logo: Buffer | null = null,
): DonneesDevisPdf {
  const snapshot = (contexte.version.snapshot ?? {}) as SnapshotDevis;
  const textes = snapshot.textes ?? {};
  const systeme = contexte.version.systemType;

  const beneficesBruts = systeme === 'AIR_EAU' ? textes.BENEFICES_AIR_EAU : textes.BENEFICES_AIR_AIR;
  const benefices = (beneficesBruts ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

  const profilCode = snapshot.profil ?? null;
  const profil = profilCode && profilCode in PROFILE_META
    ? `${PROFILE_META[profilCode as keyof typeof PROFILE_META].shortLabel} — ${PROFILE_META[profilCode as keyof typeof PROFILE_META].label}`
    : null;

  const vatRateBps = snapshot.parametres?.vatRateBps ?? null;

  return {
    numero: contexte.numero,
    versionNumber: contexte.version.versionNumber,
    emisLe: contexte.version.issuedAt.toISOString(),
    expireLe: contexte.version.expiresAt.toISOString(),
    remiseExpireLe: contexte.version.discountExpiresAt?.toISOString() ?? null,
    logo,
    entreprise: snapshot.entreprise ?? {
      name: null,
      address: null,
      siret: null,
      phone: null,
      email: null,
      rgeLabel: null,
      insurance: null,
    },
    client: {
      civilite: CIVILITES[contexte.client.civility] ?? '',
      nom: `${contexte.client.firstName} ${contexte.client.lastName}`,
      adresse: contexte.client.addressLine1,
      codePostal: contexte.client.postalCode,
      ville: contexte.client.city,
      telephone: contexte.client.phone,
      email: contexte.client.email,
    },
    chantier: {
      adresse: contexte.chantier.addressLine1,
      codePostal: contexte.chantier.postalCode,
      ville: contexte.chantier.city,
      pdl: contexte.chantier.pdl,
    },
    systeme,
    produits: snapshot.produits ?? [],
    benefices,
    lignes: contexte.version.lines
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((ligne) => ({
        kind: ligne.kind,
        label: ligne.label,
        description: ligne.description,
        reference: ligne.reference,
        quantity: ligne.quantity,
        totalCents: ligne.totalCents,
        includedInBase: ligne.includedInBase,
      })),
    financier: {
      catalogPriceCents: contexte.version.catalogPriceCents,
      discountLabel: contexte.version.discountLabel,
      discountAmountCents: contexte.version.discountAmountCents,
      priceAfterDiscountCents: contexte.version.priceAfterDiscountCents,
      mprAmountCents: contexte.version.mprAmountCents,
      ceeAmountCents: contexte.version.ceeAmountCents,
      remainingCostCents: contexte.version.remainingCostCents,
    },
    profil,
    paiement: {
      mode: contexte.version.paymentMethod,
      note: contexte.version.paymentNote,
      plafondEspecesCents: snapshot.parametres?.cashPaymentLimitCents ?? 100_000,
    },
    textes: {
      mentionAides: textes.MENTION_AIDES ?? null,
      mentionBonus: textes.MENTION_BONUS ?? null,
      // La garantie n'apparaît QUE si elle a été validée contractuellement
      // ET activée par l'administrateur.
      garantie: snapshot.parametres?.warranty10yEnabled ? (textes.GARANTIE_COMMERCIALE_10_ANS ?? null) : null,
      cgv: textes.CGV ?? null,
      mentionsLegales: textes.MENTIONS_LEGALES_DEVIS ?? null,
      dateInstallation: textes.DATE_INSTALLATION_PREVISIONNELLE ?? null,
    },
    dimensionnement: snapshot.dimensionnement
      ? {
          status: snapshot.dimensionnement.status ?? null,
          heatLossW: snapshot.dimensionnement.heatLossW ?? null,
          requiredPowerW: snapshot.dimensionnement.requiredPowerW ?? null,
        }
      : null,
    tvaMention:
      vatRateBps !== null
        ? `Montants exprimés TTC, TVA ${(vatRateBps / 100).toFixed(1).replace('.', ',')} %.`
        : 'Montants exprimés TTC. Taux de TVA applicable : PARAMÉTRAGE / VALIDATION REQUIS.',
    alertes: (snapshot.alertes ?? [])
      .filter((a) => a.level !== 'INFO')
      .map((a) => a.message),
  };
}

export async function rendreDevisPdf(contexte: ContexteDevisPdf): Promise<{ buffer: Buffer; hash: string }> {
  const snapshot = (contexte.version.snapshot ?? {}) as { entreprise?: { logoPath?: string | null } };
  const logo = await chargerLogo(snapshot.entreprise?.logoPath ?? null);
  // Toute chaîne est assainie avant le rendu : un caractère non géré par la
  // police fausserait la mise en page.
  const donnees = assainirPourPdf(construireDonneesDevis(contexte, logo));
  // Le typage de renderToBuffer attend un <Document> ; DevisPdf en renvoie un.
  const element = createElement(DevisPdf, { d: donnees }) as React.ReactElement<DocumentProps>;
  const buffer = Buffer.from(await renderToBuffer(element));
  return { buffer, hash: createHash('sha256').update(buffer).digest('hex') };
}

export type { Prisma };
