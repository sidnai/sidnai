import { describe, expect, it } from 'vitest';
import { runQuoteChecks, type QuoteCheckInput } from '@/lib/engines/quote-checks';
import { addDays } from '@/lib/engines/financial';
import { eur } from '@/lib/money';

const NOW = new Date('2026-09-10T09:00:00.000Z');

/** Dossier complet et cohérent : la signature doit être autorisée. */
const validInput = (): QuoteCheckInput => ({
  systemType: 'AIR_EAU',
  customer: { firstName: 'Jean', lastName: 'Dupont', phone: '0600000000' },
  siteAddress: { addressLine1: '12 rue des Lilas', postalCode: '69000', city: 'Lyon' },
  productReferences: [{ reference: 'CS3800i AW 10 O-S', label: 'PAC Air/Eau', existsInCatalog: true }],
  powerSupply: 'MONOPHASE',
  requiredPowerSupply: 'MONOPHASE',
  pricing: { salePriceCents: eur(16_390), hasBase: true, blocking: false },
  aids: {
    computed: true,
    mprSchemeActive: true,
    ceeSchemeActive: true,
    mprAmountCents: eur(5_000),
    ceeAmountCents: eur(8_650),
    blocking: false,
  },
  financial: {
    catalogPriceCents: eur(17_772),
    discountAmountCents: eur(1_382),
    priceAfterDiscountCents: eur(16_390),
    remainingCostCents: eur(2_740),
    quoteExpiresAt: addDays(NOW, 25),
    discountExpiresAt: addDays(NOW, 28),
  },
  sizing: { performed: true, status: 'CONFORME' },
  engineWarnings: [],
  paymentMethod: 'VIREMENT',
  cashPaymentLimitCents: eur(1_000),
  unvalidatedTexts: [],
  referenceDate: NOW,
});

const codeStatus = (input: QuoteCheckInput, code: string) =>
  runQuoteChecks(input).checks.find((c) => c.code === code)?.status;

describe('Contrôles avant signature', () => {
  it('autorise la signature sur un dossier complet et cohérent', () => {
    const report = runQuoteChecks(validInput());
    expect(report.canSign).toBe(true);
    expect(report.blockingCount).toBe(0);
  });

  it('bloque si le client n’est pas identifié', () => {
    const input = validInput();
    input.customer = { firstName: 'Jean', lastName: '', phone: '0600000000' };
    expect(codeStatus(input, 'CLIENT_IDENTIFIE')).toBe('BLOQUANT');
    expect(runQuoteChecks(input).canSign).toBe(false);
  });

  it('bloque si l’adresse du chantier est incomplète', () => {
    const input = validInput();
    input.siteAddress = { addressLine1: '12 rue des Lilas', postalCode: '', city: 'Lyon' };
    expect(codeStatus(input, 'ADRESSE_CHANTIER')).toBe('BLOQUANT');
  });

  it('bloque si aucun matériel n’est sélectionné', () => {
    const input = validInput();
    input.productReferences = [];
    expect(codeStatus(input, 'MATERIEL_SELECTIONNE')).toBe('BLOQUANT');
  });

  it('bloque une référence absente du catalogue', () => {
    const input = validInput();
    input.productReferences = [{ reference: 'REF-INVENTEE', label: 'PAC', existsInCatalog: false }];
    expect(codeStatus(input, 'REFERENCE_EXISTANTE')).toBe('BLOQUANT');
  });

  it('bloque une incompatibilité mono / tri', () => {
    const input = validInput();
    input.powerSupply = 'MONOPHASE';
    input.requiredPowerSupply = 'TRIPHASE';
    expect(codeStatus(input, 'ALIMENTATION_COMPATIBLE')).toBe('BLOQUANT');
  });

  it('bloque un pricing invalide', () => {
    const input = validInput();
    input.pricing = { salePriceCents: 0, hasBase: false, blocking: true };
    expect(codeStatus(input, 'PRICING_VALIDE')).toBe('BLOQUANT');
  });

  it('bloque si un barème d’aides n’est pas actif', () => {
    const input = validInput();
    input.aids = { ...input.aids, ceeSchemeActive: false };
    expect(codeStatus(input, 'AIDES_BAREME_ACTIF')).toBe('BLOQUANT');
  });

  it('bloque un reste à charge mathématiquement faux', () => {
    const input = validInput();
    input.financial = { ...input.financial, remainingCostCents: eur(1_000) };
    expect(codeStatus(input, 'RESTE_A_CHARGE_COHERENT')).toBe('BLOQUANT');
  });

  it('bloque un devis expiré', () => {
    const input = validInput();
    input.referenceDate = addDays(NOW, 26);
    expect(codeStatus(input, 'DEVIS_NON_EXPIRE')).toBe('BLOQUANT');
  });

  it('bloque une remise commerciale expirée', () => {
    const input = validInput();
    input.financial = { ...input.financial, quoteExpiresAt: addDays(NOW, 60) };
    input.referenceDate = addDays(NOW, 29);
    expect(codeStatus(input, 'REMISE_NON_EXPIREE')).toBe('BLOQUANT');
  });

  it('bloque un règlement en espèces au-delà de la limite', () => {
    const input = validInput();
    input.paymentMethod = 'ESPECES';
    expect(codeStatus(input, 'PAIEMENT_ESPECES')).toBe('BLOQUANT');
  });

  it('accepte un règlement en espèces sous la limite', () => {
    const input = validInput();
    input.paymentMethod = 'ESPECES';
    input.financial = {
      ...input.financial,
      catalogPriceCents: eur(10_000 + 1_382),
      priceAfterDiscountCents: eur(10_000),
      remainingCostCents: eur(10_000) - eur(5_000) - eur(8_650) < 0 ? 0 : eur(10_000) - eur(5_000) - eur(8_650),
    };
    // Reste à charge borné à 0 -> incohérence arithmétique attendue ici,
    // on isole donc uniquement le contrôle espèces.
    expect(codeStatus(input, 'PAIEMENT_ESPECES')).toBe('OK');
  });

  it('signale sans bloquer un dimensionnement à valider techniquement', () => {
    const input = validInput();
    input.sizing = { performed: true, status: 'VALIDATION_TECHNIQUE_REQUISE' };
    const report = runQuoteChecks(input);
    expect(report.checks.find((c) => c.code === 'DIMENSIONNEMENT')?.status).toBe('ATTENTION');
    expect(report.canSign).toBe(true);
  });

  it('signale sans bloquer des textes contractuels non validés', () => {
    const input = validInput();
    input.unvalidatedTexts = ['Garantie commerciale 10 ans'];
    const report = runQuoteChecks(input);
    expect(report.checks.find((c) => c.code === 'TEXTES_CONTRACTUELS')?.status).toBe('ATTENTION');
    expect(report.canSign).toBe(true);
  });

  it('bloque une option incohérente remontée par le moteur de pricing', () => {
    const input = validInput();
    input.engineWarnings = [
      { code: 'OPTION_ALIMENTATION_INCOHERENTE', level: 'BLOQUANT', message: 'Option triphasé sur logement monophasé.' },
    ];
    expect(codeStatus(input, 'OPTIONS_COHERENTES')).toBe('BLOQUANT');
  });
});
