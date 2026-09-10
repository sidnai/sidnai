/**
 * Vérification de bout en bout du parcours commercial, sur base réelle.
 * Simule un rendez-vous complet : client, logement, foyer, aides,
 * dimensionnement, solution, prix, devis, contrôles, signature.
 *   npx tsx scripts/verification-complete.mts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { trouverOpportunite, genererReference } from '../src/lib/server/opportunites';
import { calculerDevis, enregistrerBrouillon, lireConfiguration } from '../src/lib/server/devis';
import { calculerAirEau, persisterAirEau } from '../src/lib/server/dimensionnement';
import { loadAidSchemes } from '../src/lib/server/snapshots';
import { calculateAids } from '../src/lib/engines/aids';
import { formatCents } from '../src/lib/money';

const prisma = new PrismaClient();
const ok = (label: string, valeur: unknown) => console.log(`  ✓ ${label.padEnd(42)} ${valeur}`);

const user = await prisma.user.findFirstOrThrow({ where: { role: 'COMMERCIAL' } });
const session = {
  id: user.id, email: user.email, firstName: user.firstName,
  lastName: user.lastName, role: user.role, canSignSizingNote: user.canSignSizingNote,
};

console.log('\n=== 1. Client et logement ===');
const reference = await genererReference();
const customer = await prisma.customer.create({
  data: {
    civility: 'M_ET_MME', firstName: 'Vérification', lastName: 'Parcours',
    phone: '0600000000', addressLine1: '5 allée des Tests',
    postalCode: '93200', city: 'Saint-Denis', department: '93', ownerId: user.id,
    household: { create: { peopleCount: 4, taxableIncomeCents: 4_500_000, ileDeFrance: true } },
  },
});
const property = await prisma.property.create({
  data: {
    customerId: customer.id, addressLine1: '5 allée des Tests', postalCode: '93200',
    city: 'Saint-Denis', department: '93', propertyType: 'MAISON', heatedAreaM2: 85,
    ceilingHeightCm: 250, insulationLevel: 'MOYENNE', emitterType: 'RADIATEURS_BASSE_TEMPERATURE',
    targetFlowTempC: 45, domesticHotWater: 'BALLON_ELECTRIQUE',
    electrical: { create: { powerSupply: 'TRIPHASE', pdlPrm: '98765432109876', linkyMeter: true } },
  },
});
const opportunite = await prisma.opportunity.create({
  data: {
    reference, customerId: customer.id, propertyId: property.id, ownerId: user.id,
    systemType: 'AIR_EAU', status: 'RDV_EN_COURS', visit: { create: {} },
  },
});
ok('Dossier créé', reference);
ok('Département déduit', `${property.department} (Île-de-France)`);

console.log('\n=== 2. Aides ===');
const schemes = await loadAidSchemes('AIR_EAU');
const aides = calculateAids({
  household: { peopleCount: 4, taxableIncomeCents: 4_500_000, ileDeFrance: true },
  systemType: 'AIR_EAU', heatedAreaM2: 85,
  incomeThresholdScheme: schemes.incomeThresholds, mprScheme: schemes.mpr, ceeScheme: schemes.cee,
});
ok('Profil (4 pers., 45 000 €, IDF)', aides.profile);
ok("MaPrimeRénov'", formatCents(aides.mprAmountCents));
ok('CEE (85 m² → décote appliquée)', formatCents(aides.ceeAmountCents));

console.log('\n=== 3. Dimensionnement ===');
let charge = (await trouverOpportunite(opportunite.id, session))!;
const sizing = await calculerAirEau(charge, { indoorSetpointC: 20 });
await persisterAirEau(opportunite.id, sizing);
ok('Statut', sizing.status);
ok('Machine proposée', sizing.proposedProduct?.commercialRef ?? 'aucune (garde-fou actif)');

console.log('\n=== 4. Devis ===');
charge = (await trouverOpportunite(opportunite.id, session))!;
const groupe = await prisma.product.findFirstOrThrow({ where: { commercialRef: 'CS3800i AW 10 O-T' } });
await enregistrerBrouillon(charge, {
  ...lireConfiguration(null),
  selectedProductIds: [groupe.id],
  selectedOptionCodes: ['AIR_EAU_OPT_TRIPHASE', 'AIR_EAU_OPT_BALLON_THERMO'],
  paymentMethod: 'VIREMENT', paymentNote: null,
});
charge = (await trouverOpportunite(opportunite.id, session))!;
const version = charge.quotes[0]!.versions[0]!;
const calcul = await calculerDevis(charge, lireConfiguration(version.snapshot));

ok('Référence retenue (triphasé)', groupe.commercialRef);
ok('Prix de vente réel', formatCents(calcul.pricing.salePriceCents));
ok('Prix catalogue', formatCents(calcul.financial!.catalogPriceCents));
ok('Remise', `${calcul.financial!.discountLabel} ${formatCents(calcul.financial!.discountAmountCents)}`);
ok('Prix après remise', formatCents(calcul.financial!.priceAfterDiscountCents));
ok('RESTE À CHARGE', formatCents(calcul.financial!.remainingCostCents));
ok('Devis valable jusqu’au', calcul.financial!.quoteExpiresAt.toLocaleDateString('fr-FR'));
ok('Remise valable jusqu’au', calcul.financial!.discountExpiresAt!.toLocaleDateString('fr-FR'));

console.log('\n=== 5. Contrôles avant signature ===');
for (const c of calcul.checks.checks) {
  const icone = c.status === 'OK' ? '✓' : c.status === 'ATTENTION' ? '!' : '✕';
  console.log(`  ${icone} ${c.label}`);
}
console.log(`\n  Signature autorisée : ${calcul.checks.canSign ? 'OUI' : 'NON'}`);

await prisma.customer.delete({ where: { id: customer.id } });
console.log('\n  (jeu de vérification supprimé)\n');
await prisma.$disconnect();
