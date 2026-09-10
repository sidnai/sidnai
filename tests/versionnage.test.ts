/**
 * Test d'intégration du VERSIONNAGE (§30).
 *
 * Garantie vérifiée ici : si l'administrateur modifie un tarif demain, un devis
 * créé aujourd'hui ne change pas rétroactivement. Ce test s'exécute sur une
 * vraie base PostgreSQL ; il est ignoré si DATABASE_URL n'est pas disponible.
 */

import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { calculerDevis, enregistrerBrouillon, lireConfiguration } from '@/lib/server/devis';
import { trouverOpportunite } from '@/lib/server/opportunites';
import { eur } from '@/lib/money';

const prisma = new PrismaClient();

let disponible = false;
try {
  await prisma.$queryRaw`SELECT 1`;
  disponible = true;
} catch {
  disponible = false;
}

const suite = disponible ? describe : describe.skip;

let commercial: { id: string; email: string; firstName: string; lastName: string; role: 'COMMERCIAL' | 'ADMINISTRATEUR' | 'ADMINISTRATIF' | 'TECHNIQUE'; canSignSizingNote: boolean };
let opportuniteId: string;
let customerId: string;
let tarifInitialId: string;

beforeAll(async () => {
  if (!disponible) return;

  const user = await prisma.user.findFirstOrThrow({ where: { role: 'COMMERCIAL' } });
  commercial = {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    canSignSizingNote: user.canSignSizingNote,
  };

  const customer = await prisma.customer.create({
    data: {
      civility: 'M',
      firstName: 'Test',
      lastName: 'Versionnage',
      phone: '0600000000',
      addressLine1: '1 rue du Test',
      postalCode: '69000',
      city: 'Lyon',
      department: '69',
      ownerId: user.id,
      household: { create: { peopleCount: 2, taxableIncomeCents: eur(15_000), ileDeFrance: false } },
    },
  });
  customerId = customer.id;

  const property = await prisma.property.create({
    data: {
      customerId: customer.id,
      addressLine1: '1 rue du Test',
      postalCode: '69000',
      city: 'Lyon',
      department: '69',
      heatedAreaM2: 120,
      ceilingHeightCm: 250,
      insulationLevel: 'MOYENNE',
      electrical: { create: { powerSupply: 'MONOPHASE' } },
    },
  });

  const opportunite = await prisma.opportunity.create({
    data: {
      reference: `RC-TEST-${Date.now()}`,
      customerId: customer.id,
      propertyId: property.id,
      ownerId: user.id,
      systemType: 'AIR_EAU',
      visit: { create: {} },
    },
  });
  opportuniteId = opportunite.id;

  const tarif = await prisma.priceRule.findFirstOrThrow({
    where: { code: 'AIR_EAU_BASE', active: true },
  });
  tarifInitialId = tarif.id;
});

afterAll(async () => {
  if (disponible) {
    // Nettoyage : on restaure le tarif d'origine et on supprime le jeu de test.
    await prisma.priceRule.deleteMany({ where: { code: 'AIR_EAU_BASE', id: { not: tarifInitialId } } });
    await prisma.priceRule.update({
      where: { id: tarifInitialId },
      data: { active: true, validUntil: null },
    });
    await prisma.customer.deleteMany({ where: { id: customerId } });
  }
  await prisma.$disconnect();
});

suite('Versionnage des devis', () => {
  it("fige le prix au moment de l'émission", async () => {
    const opportunite = (await trouverOpportunite(opportuniteId, commercial))!;

    // 1. Devis établi avec le tarif en vigueur (16 390 €).
    await enregistrerBrouillon(opportunite, {
      ...lireConfiguration(null),
      selectedProductIds: [],
      selectedOptionCodes: [],
      paymentMethod: 'VIREMENT',
      paymentNote: null,
    });

    const avant = await prisma.quoteVersion.findFirstOrThrow({
      where: { quote: { opportunityId: opportuniteId } },
      orderBy: { versionNumber: 'desc' },
    });
    expect(avant.priceAfterDiscountCents).toBe(eur(16_390));

    // On verrouille la version, comme le ferait une signature.
    await prisma.quoteVersion.update({
      where: { id: avant.id },
      data: { locked: true, frozenAt: new Date() },
    });

    // 2. L'administrateur change le tarif : nouvelle version, ancienne clôturée.
    const maintenant = new Date();
    const ancien = await prisma.priceRule.findUniqueOrThrow({ where: { id: tarifInitialId } });
    await prisma.priceRule.update({
      where: { id: tarifInitialId },
      data: { active: false, validUntil: maintenant },
    });
    await prisma.priceRule.create({
      data: {
        code: ancien.code,
        label: ancien.label,
        kind: ancien.kind,
        systemType: ancien.systemType,
        amountCents: eur(18_900),
        conditions: ancien.conditions ?? undefined,
        validFrom: maintenant,
        active: true,
        version: ancien.version + 1,
      },
    });

    // 3. La version déjà émise n'a pas bougé.
    const apres = await prisma.quoteVersion.findUniqueOrThrow({ where: { id: avant.id } });
    expect(apres.priceAfterDiscountCents).toBe(eur(16_390));
    expect(apres.catalogPriceCents).toBe(avant.catalogPriceCents);
    expect(apres.remainingCostCents).toBe(avant.remainingCostCents);

    // Le snapshot conserve la règle tarifaire d'origine.
    const snapshot = apres.snapshot as { reglesTarifaires?: Array<{ code: string; amountCents: number }> };
    const regle = snapshot.reglesTarifaires?.find((r) => r.code === 'AIR_EAU_BASE');
    expect(regle?.amountCents).toBe(eur(16_390));

    // 4. Un nouveau calcul, lui, applique bien le nouveau tarif.
    const rechargee = (await trouverOpportunite(opportuniteId, commercial))!;
    const nouveau = await calculerDevis(rechargee, lireConfiguration(apres.snapshot));
    expect(nouveau.pricing.salePriceCents).toBe(eur(18_900));
  });

  it('crée une nouvelle version au lieu de modifier une version verrouillée', async () => {
    const opportunite = (await trouverOpportunite(opportuniteId, commercial))!;
    const avant = await prisma.quoteVersion.count({ where: { quote: { opportunityId: opportuniteId } } });

    await enregistrerBrouillon(opportunite, {
      ...lireConfiguration(null),
      selectedProductIds: [],
      selectedOptionCodes: ['AIR_EAU_OPT_BI_ZONE'],
      paymentMethod: 'VIREMENT',
      paymentNote: null,
    });

    const apres = await prisma.quoteVersion.count({ where: { quote: { opportunityId: opportuniteId } } });
    expect(apres).toBe(avant + 1);

    const versions = await prisma.quoteVersion.findMany({
      where: { quote: { opportunityId: opportuniteId } },
      orderBy: { versionNumber: 'asc' },
    });
    // La version verrouillée reste intacte et est référencée par la suivante.
    expect(versions[0]!.locked).toBe(true);
    expect(versions[0]!.priceAfterDiscountCents).toBe(eur(16_390));
    expect(versions[1]!.supersedesId).toBe(versions[0]!.id);
  });
});
