/**
 * Test d'intégration du parcours commercial complet, sur la base réelle :
 * sélection du matériel, options, édition du devis, contrôles et rendu PDF.
 *   npx tsx scripts/parcours-test.mts <opportuniteId>
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { trouverOpportunite } from '../src/lib/server/opportunites';
import { calculerDevis, enregistrerBrouillon, lireConfiguration } from '../src/lib/server/devis';
import { rendreDevisPdf } from '../src/lib/pdf/rendu';
import { formatCents } from '../src/lib/money';

const prisma = new PrismaClient();
const opportuniteId = process.argv[2]!;
const user = await prisma.user.findUniqueOrThrow({ where: { email: 'commercial@rapide-chauffage.fr' } });
const session = { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role, canSignSizingNote: user.canSignSizingNote };

let opportunite = await trouverOpportunite(opportuniteId, session);
const groupe = await prisma.product.findFirstOrThrow({ where: { commercialRef: 'CS3800i AW 10 O-S' } });

await enregistrerBrouillon(opportunite, {
  ...lireConfiguration(null),
  selectedProductIds: [groupe.id],
  selectedOptionCodes: ['AIR_EAU_OPT_BI_ZONE'],
  paymentMethod: 'VIREMENT',
  paymentNote: null,
});

opportunite = await trouverOpportunite(opportuniteId, session);
const version = opportunite.quotes[0]!.versions[0]!;
const calcul = await calculerDevis(opportunite, lireConfiguration(version.snapshot));

console.log('\n--- Bloc financier ---');
console.log('  Prix catalogue     ', formatCents(calcul.financial!.catalogPriceCents));
console.log('  Remise             ', calcul.financial!.discountLabel, formatCents(calcul.financial!.discountAmountCents));
console.log('  Prix après remise  ', formatCents(calcul.financial!.priceAfterDiscountCents));
console.log("  MaPrimeRénov'      ", formatCents(calcul.financial!.mprAmountCents));
console.log('  CEE                ', formatCents(calcul.financial!.ceeAmountCents));
console.log('  RESTE À CHARGE     ', formatCents(calcul.financial!.remainingCostCents));
console.log('  Devis expire le    ', calcul.financial!.quoteExpiresAt.toLocaleDateString('fr-FR'));
console.log('  Remise expire le   ', calcul.financial!.discountExpiresAt?.toLocaleDateString('fr-FR'));

console.log('\n--- Contrôles avant signature ---');
for (const c of calcul.checks.checks) console.log(`  [${c.status.padEnd(9)}] ${c.label}`);
console.log('  Signature autorisée :', calcul.checks.canSign);

console.log('\n--- Rendu PDF ---');
const { buffer, hash } = await rendreDevisPdf({
  version: { ...version, lines: version.lines },
  numero: opportunite.quotes[0]!.number,
  client: opportunite.customer,
  chantier: {
    addressLine1: opportunite.property.addressLine1,
    postalCode: opportunite.property.postalCode,
    city: opportunite.property.city,
    pdl: opportunite.property.electrical?.pdlPrm ?? null,
  },
});
writeFileSync('/tmp/devis-test.pdf', buffer);
console.log(`  PDF : ${buffer.byteLength} octets, empreinte ${hash.slice(0, 16)}…`);

await prisma.$disconnect();
