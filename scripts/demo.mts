/**
 * Crée un dossier de démonstration complet (données fictives).
 * Utile pour tester le parcours sans saisir un rendez-vous à la main.
 *   npx tsx scripts/demo.mts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const commercial = await prisma.user.findUniqueOrThrow({
  where: { email: 'commercial@rapide-chauffage.fr' },
});

const existing = await prisma.opportunity.findFirst({ where: { reference: 'RC-2026-9001' } });
if (existing) {
  console.log('Dossier de démonstration déjà présent :', existing.id);
  await prisma.$disconnect();
  process.exit(0);
}

const customer = await prisma.customer.create({
  data: {
    civility: 'M_ET_MME',
    firstName: 'Camille',
    lastName: 'Martin',
    phone: '06 12 34 56 78',
    email: 'camille.martin@example.fr',
    addressLine1: '18 chemin des Vignes',
    postalCode: '69390',
    city: 'Vourles',
    department: '69',
    ownerId: commercial.id,
    household: { create: { peopleCount: 4, taxableIncomeCents: 2_000_000, ileDeFrance: false } },
  },
});

const property = await prisma.property.create({
  data: {
    customerId: customer.id,
    addressLine1: '18 chemin des Vignes',
    postalCode: '69390',
    city: 'Vourles',
    department: '69',
    propertyType: 'MAISON',
    primaryResidence: true,
    livingAreaM2: 135,
    heatedAreaM2: 120,
    ceilingHeightCm: 250,
    constructionYear: 1998,
    insulationLevel: 'MOYENNE',
    existingHeating: 'CHAUDIERE_FIOUL',
    emitterType: 'RADIATEURS_BASSE_TEMPERATURE',
    targetFlowTempC: 45,
    domesticHotWater: 'BALLON_ELECTRIQUE',
    climateZoneCode: 'H1',
    electrical: {
      create: {
        powerSupply: 'MONOPHASE',
        subscribedPowerKva: 12,
        pdlPrm: '12345678901234',
        linkyMeter: true,
      },
    },
  },
});

const opportunity = await prisma.opportunity.create({
  data: {
    reference: 'RC-2026-9001',
    customerId: customer.id,
    propertyId: property.id,
    ownerId: commercial.id,
    systemType: 'AIR_EAU',
    status: 'RDV_EN_COURS',
    visit: {
      create: {
        outdoorUnitLocation: 'Pignon nord, à 2 m du tableau',
        outdoorUnitSupport: 'DALLE_A_CREER',
        comments: 'Accès facile par le portail latéral.',
      },
    },
  },
});

console.log('Dossier de démonstration créé :', opportunity.id);
console.log(`  http://localhost:3000/opportunites/${opportunity.id}/aides`);
await prisma.$disconnect();
