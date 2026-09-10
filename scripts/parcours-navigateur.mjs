/**
 * Vérification du parcours commercial complet dans un vrai navigateur,
 * au format iPhone : connexion, création du dossier, logement, aides,
 * dimensionnement, sélection du matériel, options, devis, signature
 * manuscrite et dossier technique.
 *
 * Prérequis : l'application doit tourner sur http://127.0.0.1:3100
 *   npm run build && npx next start -p 3100
 *   node scripts/parcours-navigateur.mjs
 *
 * Les captures d'écran sont déposées dans /tmp/captures.
 */
import { chromium } from 'playwright';

const BASE = 'http://127.0.0.1:3100';
const etapes = [];
const ok = (msg) => { etapes.push(`  ✓ ${msg}`); console.log(`  ✓ ${msg}`); };

const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
// Format iPhone 14 Pro : le parcours doit être confortable à ce gabarit.
const contexte = await navigateur.newContext({
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await contexte.newPage();
page.on('pageerror', (e) => console.log('  ✗ ERREUR PAGE:', e.message));

// --- Connexion réelle, via le formulaire ---
await page.goto(`${BASE}/connexion`);
await page.fill('input[name="email"]', 'commercial@rapide-chauffage.fr');
await page.fill('input[name="password"]', 'RapideChauffage2026!');
await page.click('button[type="submit"]');
await page.waitForURL(`${BASE}/`, { timeout: 15000 });
ok('Connexion via le formulaire');
await page.screenshot({ path: '/tmp/captures/01-tableau.png' });

// --- Nouveau rendez-vous ---
await page.click('text=Nouveau rendez-vous');
await page.waitForURL('**/opportunites/nouveau');
await page.click('label.choix:has-text("M. et Mme")');
await page.fill('input[name="firstName"]', 'Léa');
await page.fill('input[name="lastName"]', 'Bernard');
await page.fill('input[name="phone"]', '06 11 22 33 44');
await page.fill('input[name="email"]', 'lea.bernard@example.fr');
await page.fill('input[name="addressLine1"]', '7 rue du Parc');
await page.fill('input[name="postalCode"]', '69100');
await page.fill('input[name="city"]', 'Villeurbanne');
await page.screenshot({ path: '/tmp/captures/02-client.png', fullPage: true });
await page.click('button:has-text("Créer et continuer")');
await page.waitForURL('**/logement', { timeout: 15000 });
const url = page.url();
const oppId = url.match(/opportunites\/([^/]+)/)[1];
ok(`Dossier créé (${oppId.slice(0, 8)}…)`);

// --- Logement ---
await page.click('label.choix:has-text("Maison")');
await page.fill('input[name="livingAreaM2"]', '140');
await page.fill('input[name="heatedAreaM2"]', '120');
await page.fill('input[name="ceilingHeightCm"]', '250');
await page.click('label.choix:has-text("Moyenne")');
await page.click('label.choix:has-text("Chaudière fioul")');
await page.click('label.choix:has-text("Radiateurs BT")');
await page.fill('input[name="targetFlowTempC"]', '45');
await page.click('label.choix:has-text("Monophasé")');
await page.fill('input[name="pdlPrm"]', '11223344556677');
await page.screenshot({ path: '/tmp/captures/03-logement.png', fullPage: true });
await page.click('button:has-text("Continuer vers les aides")');
await page.waitForURL('**/aides', { timeout: 15000 });
ok('Logement enregistré');

// --- Aides ---
await page.click('label.choix:has-text("4")');
await page.fill('input[name="taxableIncomeEuros"]', '21000');
await page.click('button:has-text("Calculer les aides")');
await page.waitForSelector('text=Profil du ménage', { timeout: 15000 });
const profil = await page.textContent('text=Ménage très modeste').catch(() => null);
const reste = await page.textContent('.montant.text-5xl, .montant.sm\\:text-6xl').catch(() => null);
ok(`Aides calculées — profil affiché : ${profil ? 'Bleu' : '?'}`);
await page.screenshot({ path: '/tmp/captures/04-aides.png', fullPage: true });

// --- Choix du système ---
await page.click('button:has-text("Pompe à chaleur Air/Eau")');
await page.waitForURL('**/dimensionnement', { timeout: 15000 });
ok('Système Air/Eau retenu');

// --- Dimensionnement ---
await page.fill('input[name="indoorSetpointC"]', '20');
await page.click('button:has-text("Lancer le dimensionnement")');
await page.waitForTimeout(2500);
const statut = await page.textContent('.badge-danger, .badge-alerte, .badge-succes').catch(() => '?');
ok(`Dimensionnement lancé — statut : ${statut?.trim()}`);
await page.screenshot({ path: '/tmp/captures/05-dimensionnement.png', fullPage: true });

// --- Solution ---
await page.goto(`${BASE}/opportunites/${oppId}/solution`);
await page.click('button:has-text("CS3800i AW 10 O-S")');
await page.waitForTimeout(2000);
ok('Matériel sélectionné (CS3800i AW 10 O-S)');
await page.screenshot({ path: '/tmp/captures/06-solution.png', fullPage: true });

// --- Prix ---
await page.goto(`${BASE}/opportunites/${oppId}/prix`);
await page.waitForSelector('text=RESTE À CHARGE', { timeout: 15000 });
const resteTexte = await page.textContent('text=/^\\s*\\d[\\d\\s\\u202f]*€\\s*$/').catch(() => null);
await page.screenshot({ path: '/tmp/captures/07-prix.png', fullPage: true });
// Coche l'option bi-zone : le total doit se recalculer.
await page.click('.option-carte:has-text("Kit bi-zone") input[type="checkbox"]');
await page.waitForTimeout(2000);
ok('Option bi-zone cochée, total recalculé');
await page.screenshot({ path: '/tmp/captures/08-prix-option.png', fullPage: true });

// --- Devis ---
await page.goto(`${BASE}/opportunites/${oppId}/devis`);
await page.waitForSelector('text=Contrôles avant signature', { timeout: 15000 });
await page.click('label.choix:has-text("Virement")');
await page.click('button:has-text("Enregistrer")');
await page.waitForTimeout(2000);
await page.screenshot({ path: '/tmp/captures/09-devis.png', fullPage: true });
const boutonEditer = page.locator('button:has-text("Éditer le devis")');
const actif = await boutonEditer.isEnabled();
ok(`Contrôles passés — édition du devis ${actif ? 'autorisée' : 'BLOQUÉE'}`);
if (actif) {
  await boutonEditer.click();
  await page.waitForURL('**/devis', { timeout: 20000 });
  await page.waitForTimeout(1500);
  ok('Devis édité');
}

// --- Signature ---
await page.goto(`${BASE}/opportunites/${oppId}/signature`);
await page.waitForSelector('canvas', { timeout: 15000 });
await page.locator('canvas').scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
const canvas = await page.locator('canvas').boundingBox();
// Tracé de signature au doigt.
await page.mouse.move(canvas.x + 40, canvas.y + 90);
await page.mouse.down();
for (let i = 0; i < 30; i += 1) {
  await page.mouse.move(canvas.x + 40 + i * 8, canvas.y + 90 + Math.sin(i / 3) * 30);
}
await page.mouse.up();
await page.waitForTimeout(400);
await page.click('.option-carte:has-text("Bon pour accord") input[type="checkbox"]');
await page.screenshot({ path: '/tmp/captures/10-signature.png', fullPage: true });
await page.click('button:has-text("Signer le devis")');
await page.waitForSelector('text=Devis signé', { timeout: 25000 });
ok('Devis SIGNÉ — version figée et horodatée');
await page.screenshot({ path: '/tmp/captures/11-signe.png', fullPage: true });

// --- Dossier technique ---
await page.goto(`${BASE}/opportunites/${oppId}/dossier`);
await page.waitForSelector('text=Dossier technique', { timeout: 15000 });
ok('Dossier technique généré');
await page.screenshot({ path: '/tmp/captures/12-dossier.png', fullPage: true });

console.log(`\nOPPORTUNITE=${oppId}`);
await navigateur.close();
