/**
 * SEED — données de référence de la V1.
 *
 * RÈGLE ABSOLUE APPLIQUÉE ICI : chaque valeur provient du cahier des charges
 * « CRM Rapide Chauffage V1.0 » ou de la documentation Bosch qu'il cite.
 * Aucune valeur technique, tarifaire ou réglementaire n'est inventée.
 *
 * Les données NON FOURNIES par le cahier des charges sont créées en tant que
 * lignes VIDES marquées « PARAMÉTRAGE / VALIDATION REQUIS », de sorte que
 * l'administrateur voie exactement ce qu'il reste à renseigner.
 */

import 'dotenv/config';
import { PrismaClient, Prisma } from '@prisma/client';
import { hashPassword } from '../src/lib/auth/password';

const prisma = new PrismaClient();

/** Euros -> centimes entiers (le seed n'utilise jamais de flottants). */
const eur = (value: number): number => Math.round(value * 100);

const VALID_FROM = new Date('2026-01-01T00:00:00.000Z');
const SRC_ANAH_MODE_EMPLOI = "ANAH - MaPrimeRénov' Mode d'emploi 2026 (plafonds au 1er janvier 2026)";
const SRC_ANAH_GUIDE = 'ANAH - Guide des aides financières 2026';
const SRC_CDC = 'Cahier des charges CRM Rapide Chauffage V1.0 - 9 septembre 2026';
const SRC_BOSCH_AW = 'Brochure Bosch Compress 3800i AW, mai 2026, réf. 9000000170';
const SRC_BOSCH_CLIMATE = 'Brochure Bosch - Gamme Climate 2024';
const SRC_MONKITSOLAIRE = 'Guide de dimensionnement Mon Kit Solaire 2026 (règle métier, non normative)';

const PARAM_REQUIS = 'PARAMÉTRAGE / VALIDATION REQUIS';

async function seedUsers() {
  const password = process.env.SEED_PASSWORD ?? 'RapideChauffage2026!';
  const passwordHash = await hashPassword(password);

  const users = [
    { email: 'commercial@rapide-chauffage.fr', firstName: 'Commercial', lastName: 'Terrain', role: 'COMMERCIAL' as const },
    { email: 'admin@rapide-chauffage.fr', firstName: 'Administrateur', lastName: 'CRM', role: 'ADMINISTRATEUR' as const },
    { email: 'backoffice@rapide-chauffage.fr', firstName: 'Back', lastName: 'Office', role: 'ADMINISTRATIF' as const },
    { email: 'technique@rapide-chauffage.fr', firstName: 'Référent', lastName: 'Technique', role: 'TECHNIQUE' as const },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {},
      create: {
        ...user,
        passwordHash,
        // Seul un professionnel habilité peut signer une note de dimensionnement.
        canSignSizingNote: user.role === 'TECHNIQUE',
      },
    });
  }
  console.log(`  Utilisateurs : ${users.length} (mot de passe commun : ${password})`);
}

// ---------------------------------------------------------------------------
// 1. Plafonds de ressources MaPrimeRénov' 2026 — VÉRIFIÉ (ANAH)
// ---------------------------------------------------------------------------
/** [personnes, bleu, jaune, violet] en euros — Île-de-France. */
const THRESHOLDS_IDF: Array<[number | null, number, number, number]> = [
  [1, 24_031, 29_253, 40_851],
  [2, 35_270, 42_933, 60_051],
  [3, 42_357, 51_564, 71_846],
  [4, 49_455, 60_208, 84_562],
  [5, 56_580, 68_877, 96_817],
  [null, 7_116, 8_663, 12_257], // par personne supplémentaire
];

/** [personnes, bleu, jaune, violet] en euros — hors Île-de-France. */
const THRESHOLDS_PROVINCE: Array<[number | null, number, number, number]> = [
  [1, 17_363, 22_259, 31_185],
  [2, 25_393, 32_553, 45_842],
  [3, 30_540, 39_148, 55_196],
  [4, 35_676, 45_735, 64_550],
  [5, 40_835, 52_348, 73_907],
  [null, 5_151, 6_598, 9_357], // par personne supplémentaire
];

async function seedIncomeThresholds() {
  const scheme = await prisma.aidScheme.upsert({
    where: { id: 'scheme-plafonds-2026' },
    update: {},
    create: {
      id: 'scheme-plafonds-2026',
      type: 'MPR',
      code: 'PLAFONDS_RESSOURCES',
      label: 'Plafonds de ressources MaPrimeRénov 2026',
      sourceReference: SRC_ANAH_MODE_EMPLOI,
      validFrom: VALID_FROM,
      active: true,
      version: 1,
      notes:
        "Statut VÉRIFIÉ. Profil ROSE = RFR strictement supérieur au plafond VIOLET correspondant. Majoration appliquée par personne au-delà de 5.",
    },
  });

  await prisma.aidThreshold.deleteMany({ where: { schemeId: scheme.id } });

  const rows: Prisma.AidThresholdCreateManyInput[] = [];
  for (const [zone, table] of [
    [true, THRESHOLDS_IDF],
    [false, THRESHOLDS_PROVINCE],
  ] as const) {
    for (const [people, bleu, jaune, violet] of table) {
      rows.push({
        schemeId: scheme.id,
        peopleCount: people,
        isIncrement: people === null,
        ileDeFrance: zone,
        bleuMaxCents: eur(bleu),
        jauneMaxCents: eur(jaune),
        violetMaxCents: eur(violet),
      });
    }
  }
  await prisma.aidThreshold.createMany({ data: rows });
  console.log(`  Plafonds de ressources 2026 : ${rows.length} lignes [VÉRIFIÉ]`);
}

// ---------------------------------------------------------------------------
// 2. MaPrimeRénov' PAC Air/Eau — VÉRIFIÉ (ANAH, Guide des aides 2026)
// ---------------------------------------------------------------------------
async function seedMpr() {
  const scheme = await prisma.aidScheme.upsert({
    where: { id: 'scheme-mpr-air-eau-2026' },
    update: {},
    create: {
      id: 'scheme-mpr-air-eau-2026',
      type: 'MPR',
      code: 'MPR_PAC_AIR_EAU',
      label: "MaPrimeRénov' — PAC Air/Eau 2026",
      systemType: 'AIR_EAU',
      sourceReference: SRC_ANAH_GUIDE,
      validFrom: VALID_FROM,
      active: true,
      version: 1,
      notes: 'Statut VÉRIFIÉ. Forfaits confirmés par le Guide des aides financières ANAH 2026.',
    },
  });

  await prisma.aidAmount.deleteMany({ where: { schemeId: scheme.id } });
  await prisma.aidAmount.createMany({
    data: [
      { schemeId: scheme.id, profile: 'BLEU', amountCents: eur(5_000), minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null, note: 'Ménage très modeste' },
      { schemeId: scheme.id, profile: 'JAUNE', amountCents: eur(4_000), minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null, note: 'Ménage modeste' },
      { schemeId: scheme.id, profile: 'VIOLET', amountCents: eur(3_000), minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null, note: 'Ménage intermédiaire' },
      { schemeId: scheme.id, profile: 'ROSE', amountCents: 0, minAreaM2: null, maxAreaM2: null, reductionBelowAreaM2: null, reductionBelowAreaCents: null, note: 'Revenus supérieurs — non éligible à ce forfait' },
    ],
  });
  console.log('  MaPrimeRénov PAC Air/Eau : 4 profils [VÉRIFIÉ]');
}

// ---------------------------------------------------------------------------
// 3. CEE Air/Eau — RÈGLE MÉTIER (à adosser à un opérateur/campagne)
// ---------------------------------------------------------------------------
async function seedCee() {
  const scheme = await prisma.aidScheme.upsert({
    where: { id: 'scheme-cee-air-eau-v1' },
    update: {},
    create: {
      id: 'scheme-cee-air-eau-v1',
      type: 'CEE',
      code: 'CEE_PAC_AIR_EAU',
      label: 'Prime CEE — PAC Air/Eau (barème métier V1)',
      // ALERTE 3 du cahier des charges : le montant en euros d'une prime CEE
      // dépend du contrat avec l'obligé/délégataire. Opérateur et campagne
      // doivent être renseignés avant toute mise en production.
      operator: null,
      campaign: null,
      systemType: 'AIR_EAU',
      sourceReference: `${SRC_CDC} §6.3 — RÈGLE MÉTIER`,
      validFrom: VALID_FROM,
      active: true,
      version: 1,
      notes: `${PARAM_REQUIS} : identifier l'opérateur/délégataire et la campagne active, et apporter la preuve du barème 8 650 / 4 780 et de la décote de 1 500 € sous 90 m² avant mise en production. Les devis existants montrent d'autres montants (4 783 € / 607,62 €).`,
    },
  });

  await prisma.aidAmount.deleteMany({ where: { schemeId: scheme.id } });
  // Barème plein pour 90 à 200 m² ; décote de 1 500 € en dessous de 90 m².
  // Au-delà de 200 m² : aucune règle fournie -> le moteur refuse de calculer.
  const common = { minAreaM2: 90, maxAreaM2: 200, reductionBelowAreaM2: 90, reductionBelowAreaCents: eur(1_500) };
  await prisma.aidAmount.createMany({
    data: [
      { schemeId: scheme.id, profile: 'BLEU', amountCents: eur(8_650), ...common, note: 'Maison 90 à 200 m² ; 7 150 € si < 90 m²' },
      { schemeId: scheme.id, profile: 'JAUNE', amountCents: eur(4_780), ...common, note: 'Maison 90 à 200 m² ; 3 280 € si < 90 m²' },
      { schemeId: scheme.id, profile: 'VIOLET', amountCents: eur(4_780), ...common, note: 'Maison 90 à 200 m² ; 3 280 € si < 90 m²' },
      { schemeId: scheme.id, profile: 'ROSE', amountCents: eur(4_780), ...common, note: 'Maison 90 à 200 m² ; 3 280 € si < 90 m²' },
    ],
  });
  console.log('  CEE PAC Air/Eau : 4 profils [RÈGLE MÉTIER — opérateur/campagne à renseigner]');

  // Aucune aide Air/Air n'est paramétrée : le cahier des charges interdit
  // d'appliquer automatiquement une CEE Air/Air sans barème dédié (§20).
}

// ---------------------------------------------------------------------------
// 4. Catalogue tarifaire V1 (§7) — RÈGLE MÉTIER
// ---------------------------------------------------------------------------
async function seedPriceRules() {
  const rules: Array<Omit<Prisma.PriceRuleCreateManyInput, 'validFrom'>> = [
    {
      code: 'AIR_EAU_BASE',
      label: 'PAC Air/Eau Bosch + ballon électrique',
      kind: 'BASE',
      systemType: 'AIR_EAU',
      amountCents: eur(16_390),
      vatRateBps: null,
      conditions: { maxHeatedAreaM2: 200 },
      description:
        "Prix unique jusqu'à 200 m². La puissance Bosch sélectionnée ne modifie pas le prix dans cette V1. Taux de TVA : PARAMÉTRAGE / VALIDATION REQUIS.",
    },
    {
      code: 'AIR_EAU_OPT_BI_ZONE',
      label: 'Kit bi-zone',
      kind: 'OPTION',
      systemType: 'AIR_EAU',
      amountCents: eur(2_000),
      vatRateBps: null,
      conditions: {},
      description: 'Option cochable.',
    },
    {
      code: 'AIR_EAU_OPT_TRIPHASE',
      label: 'Alimentation triphasée',
      kind: 'OPTION',
      systemType: 'AIR_EAU',
      amountCents: eur(500),
      vatRateBps: null,
      conditions: { requiresPowerSupply: 'TRIPHASE' },
      description:
        "Option appliquée selon la configuration métier ; le champ monophasé/triphasé du logement doit être saisi.",
    },
    {
      code: 'AIR_EAU_OPT_BALLON_THERMO',
      label: 'Ballon thermodynamique (avec installation PAC Air/Eau)',
      kind: 'OPTION',
      systemType: 'AIR_EAU',
      amountCents: eur(1_500),
      vatRateBps: null,
      conditions: {},
      description:
        "Option. Aucune aide ballon thermodynamique n'est intégrée à cette offre / à ce calcul (règle métier V1).",
    },
    {
      code: 'AIR_AIR_1_SPLIT_35',
      label: '1 split 3,5 kW',
      kind: 'BASE',
      systemType: 'AIR_AIR',
      amountCents: eur(5_190),
      vatRateBps: null,
      conditions: { splitCount: 1, articleCode: '7733701736' },
      description:
        "Rattachement à la référence CL3000i-Set 35 E : RÈGLE MÉTIER À CONFIRMER par l'administrateur.",
    },
    {
      code: 'AIR_AIR_1_SPLIT_50',
      label: '1 split 5 kW',
      kind: 'BASE',
      systemType: 'AIR_AIR',
      amountCents: eur(5_690),
      vatRateBps: null,
      conditions: { splitCount: 1, articleCode: '7733701737' },
      description:
        "Rattachement à la référence CL3000i-Set 53 E : RÈGLE MÉTIER À CONFIRMER par l'administrateur.",
    },
    { code: 'AIR_AIR_2_SPLITS', label: '2 splits', kind: 'BASE', systemType: 'AIR_AIR', amountCents: eur(7_190), vatRateBps: null, conditions: { splitCount: 2 }, description: null },
    { code: 'AIR_AIR_3_SPLITS', label: '3 splits', kind: 'BASE', systemType: 'AIR_AIR', amountCents: eur(8_190), vatRateBps: null, conditions: { splitCount: 3 }, description: null },
    { code: 'AIR_AIR_4_SPLITS', label: '4 splits', kind: 'BASE', systemType: 'AIR_AIR', amountCents: eur(9_190), vatRateBps: null, conditions: { splitCount: 4 }, description: null },
    { code: 'AIR_AIR_5_SPLITS', label: '5 splits', kind: 'BASE', systemType: 'AIR_AIR', amountCents: eur(10_990), vatRateBps: null, conditions: { splitCount: 5 }, description: null },
    {
      code: 'AIR_AIR_OPT_POMPE_RELEVAGE',
      label: 'Pompe de relevage',
      kind: 'OPTION',
      systemType: 'AIR_AIR',
      amountCents: eur(180),
      vatRateBps: null,
      conditions: {},
      description: 'Option cochable.',
    },
    {
      code: 'SERVICE_ENTRETIEN_ANNUEL',
      label: 'Entretien annuel',
      kind: 'SERVICE',
      systemType: null,
      amountCents: eur(179),
      vatRateBps: null,
      // Service annuel déclenché à partir de la 4e année : il n'entre pas dans
      // le reste à charge du projet. Basculable par l'administrateur.
      conditions: { excludedFromProjectTotal: true },
      description:
        "Règle métier : aucune visite programmée pendant les 3 premières années ; rappel à partir du début de la 4e année, puis annuel. Périmètre contractuel : VALIDATION CONTRACTUELLE REQUISE.",
    },
  ];

  for (const rule of rules) {
    const existing = await prisma.priceRule.findFirst({ where: { code: rule.code, active: true } });
    if (existing) continue;
    await prisma.priceRule.create({
      data: { ...rule, conditions: rule.conditions as Prisma.InputJsonValue, validFrom: VALID_FROM, active: true, version: 1 },
    });
  }
  console.log(`  Règles tarifaires : ${rules.length} [RÈGLE MÉTIER]`);
}

// ---------------------------------------------------------------------------
// 5. Remise commerciale « Bonus écologique » (§7.3) — RÈGLE MÉTIER
// ---------------------------------------------------------------------------
async function seedDiscount() {
  const existing = await prisma.discount.findFirst({ where: { code: 'BONUS_ECOLOGIQUE', active: true } });
  if (existing) return;
  await prisma.discount.create({
    data: {
      code: 'BONUS_ECOLOGIQUE',
      // LIBELLÉ OBLIGATOIRE : toujours « Remise commerciale - Bonus écologique »,
      // jamais « Bonus écologique » seul, pour ne pas le confondre avec une aide publique.
      label: 'Remise commerciale - Bonus écologique',
      amountCents: eur(1_382),
      validityDays: 28,
      systemType: null,
      description:
        "Remise commerciale interne. Le prix catalogue est majoré du montant de la remise, puis la remise est appliquée pour retomber sur le prix de vente réel. Ne jamais présenter comme MaPrimeRénov', CEE, subvention publique ou aide de l'État.",
      validFrom: VALID_FROM,
      active: true,
      version: 1,
    },
  });
  console.log('  Remise commerciale - Bonus écologique : 1 382 € / 28 jours [RÈGLE MÉTIER]');
}

// ---------------------------------------------------------------------------
// 6. Catalogue produits Bosch — VÉRIFIÉ DOCUMENT
// ---------------------------------------------------------------------------
async function seedProducts() {
  /**
   * Compress 3800i AW — PAC air/eau monobloc R290.
   *
   * Les puissances et COP sont les valeurs CONSTRUCTEUR aux points A-7/W35 et
   * A-7/W55. C'est sur elles que porte la sélection : jamais sur la puissance
   * nominale du nom du modèle (cahier des charges §4).
   */
  const airWater: Array<{
    model: string;
    supply: 'MONOPHASE' | 'TRIPHASE';
    voltage: string;
    fans: string;
    /** Puissance disponible à A-7/W35, en watts, et COP × 100. */
    w35: { puissanceW: number; cop: number };
    /** Puissance disponible à A-7/W55, en watts, et COP × 100. */
    w55: { puissanceW: number; cop: number };
    /** Efficacité saisonnière ηs, en pourcentage. */
    etas35: number;
    etas55: number;
    /** Puissance sonore en dB(A) × 10. */
    sonoreDeciDb: number;
    dimensions: string;
  }> = [
    { model: 'CS3800i AW 4 O-S',  supply: 'MONOPHASE', voltage: '230 V', fans: 'Mono-ventilateur',
      w35: { puissanceW: 3_950,  cop: 325 }, w55: { puissanceW: 4_140,  cop: 221 },
      etas35: 196, etas55: 142, sonoreDeciDb: 477, dimensions: '804 × 1150 × 500 mm' },
    { model: 'CS3800i AW 6 O-S',  supply: 'MONOPHASE', voltage: '230 V', fans: 'Mono-ventilateur',
      w35: { puissanceW: 5_910,  cop: 312 }, w55: { puissanceW: 5_510,  cop: 221 },
      etas35: 196, etas55: 143, sonoreDeciDb: 493, dimensions: '804 × 1150 × 500 mm' },
    { model: 'CS3800i AW 7 O-S',  supply: 'MONOPHASE', voltage: '230 V', fans: 'Mono-ventilateur',
      w35: { puissanceW: 6_960,  cop: 305 }, w55: { puissanceW: 6_910,  cop: 213 },
      etas35: 195, etas55: 144, sonoreDeciDb: 499, dimensions: '804 × 1150 × 500 mm' },
    { model: 'CS3800i AW 10 O-S', supply: 'MONOPHASE', voltage: '230 V', fans: 'Double ventilateur',
      w35: { puissanceW: 10_340, cop: 320 }, w55: { puissanceW: 9_810,  cop: 220 },
      etas35: 196, etas55: 153, sonoreDeciDb: 519, dimensions: '1304 × 1150 × 500 mm' },
    { model: 'CS3800i AW 13 O-S', supply: 'MONOPHASE', voltage: '230 V', fans: 'Double ventilateur',
      w35: { puissanceW: 12_500, cop: 300 }, w55: { puissanceW: 12_770, cop: 200 },
      etas35: 207, etas55: 155, sonoreDeciDb: 530, dimensions: '1304 × 1150 × 500 mm' },
    { model: 'CS3800i AW 10 O-T', supply: 'TRIPHASE',  voltage: '400 V', fans: 'Double ventilateur',
      w35: { puissanceW: 10_320, cop: 320 }, w55: { puissanceW: 10_000, cop: 220 },
      etas35: 197, etas55: 154, sonoreDeciDb: 519, dimensions: '1304 × 1150 × 500 mm' },
    { model: 'CS3800i AW 13 O-T', supply: 'TRIPHASE',  voltage: '400 V', fans: 'Double ventilateur',
      w35: { puissanceW: 12_810, cop: 300 }, w55: { puissanceW: 13_060, cop: 200 },
      etas35: 199, etas55: 152, sonoreDeciDb: 530, dimensions: '1304 × 1150 × 500 mm' },
  ];

  for (const item of airWater) {
    const articleCode = `BOSCH-${item.model.replace(/\s/g, '-')}`;
    await prisma.product.upsert({
      where: { articleCode },
      update: {},
      create: {
        family: 'PAC_AIR_EAU_GROUPE_EXTERIEUR',
        brand: 'Bosch',
        range: 'Compress 3800i AW',
        model: item.model,
        commercialRef: item.model,
        articleCode,
        // Puissance de référence affichée : celle du point A-7/W35.
        heatingPowerW: item.w35.puissanceW,
        powerSupply: item.supply,
        refrigerant: 'R290',
        specifications: {
          ventilation: `${item.fans} / ${item.voltage}`,
          alimentation: `${item.supply === 'TRIPHASE' ? 'Triphasée' : 'Monophasée'} ${item.voltage}`,
          fluideFrigorigene: 'R290',
          prpAnnonce: '0,02',
          temperatureDepartMax: '75 °C',
          temperatureDepartJusquaMoins10: '70 °C jusqu’à -10 °C extérieur',
          typeMachine: 'PAC air/eau monobloc',
          puissanceA7W35: `${(item.w35.puissanceW / 1000).toFixed(2)} kW`,
          copA7W35: (item.w35.cop / 100).toFixed(2),
          puissanceA7W55: `${(item.w55.puissanceW / 1000).toFixed(2)} kW`,
          copA7W55: (item.w55.cop / 100).toFixed(2),
          etasChauffage35: `${item.etas35} %`,
          etasChauffage55: `${item.etas55} %`,
          puissanceSonore: `${(item.sonoreDeciDb / 10).toFixed(1)} dB(A)`,
          dimensions: item.dimensions,
          connectivite: 'Interface UI 800, passerelle Wi-Fi K 40 RF, HomeCom Easy',
        },
        sourceDocument: SRC_BOSCH_AW,
        sourceVersion: 'mai 2026',
        active: true,
        notes:
          "Sélection effectuée sur la puissance DISPONIBLE aux points A-7/W35 et A-7/W55, jamais sur la puissance nominale du nom du modèle.",
        // Points de performance : c'est la base de comparaison du moteur.
        performancePoints: {
          create: [
            { outdoorTempDeciC: -70, flowTempC: 35, availablePowerW: item.w35.puissanceW, cop: item.w35.cop, sourceDocument: SRC_BOSCH_AW },
            { outdoorTempDeciC: -70, flowTempC: 55, availablePowerW: item.w55.puissanceW, cop: item.w55.cop, sourceDocument: SRC_BOSCH_AW },
          ],
        },
      },
    });
  }

  /** Unités intérieures Air/Eau — caractéristiques constructeur fournies. */
  const indoorAirWater: Array<{
    model: string;
    label: string;
    ecsLitres: number | null;
    dimensions: string;
    poids: string;
  }> = [
    {
      model: 'AWMi',
      label: 'Colonne intérieure avec ballon ECS intégré',
      ecsLitres: 179,
      dimensions: '1690 × 600 × 602 mm',
      poids: '93 kg',
    },
    {
      model: 'AWMHi',
      label: 'Colonne intérieure avec ballon ECS intégré et appoint',
      ecsLitres: 179,
      dimensions: '1690 × 600 × 602 mm',
      poids: '98 kg',
    },
    {
      model: 'AWEi',
      label: 'Module intérieur mural, sans stockage ECS intégré',
      ecsLitres: null,
      dimensions: '746 × 400 × 297 mm',
      poids: '20,5 kg',
    },
  ];

  for (const item of indoorAirWater) {
    await prisma.product.upsert({
      where: { articleCode: `BOSCH-${item.model}` },
      update: {},
      create: {
        family: 'PAC_AIR_EAU_UNITE_INTERIEURE',
        brand: 'Bosch',
        range: 'Compress 3800i AW',
        model: item.model,
        commercialRef: item.model,
        articleCode: `BOSCH-${item.model}`,
        specifications: {
          type: item.label,
          ballonEcsIntegre: item.ecsLitres ? `${item.ecsLitres} litres` : 'aucun',
          temperatureDepartMax: '75 °C',
          alimentation: '230 V ou 400 V',
          dimensions: item.dimensions,
          poids: item.poids,
        },
        sourceDocument: SRC_BOSCH_AW,
        sourceVersion: 'mai 2026',
        active: true,
        notes: null,
      },
    });
  }

  /** Climate 3000i — mono-split. Codes article VÉRIFIÉ DOCUMENT. */
  const monoSplits = [
    { model: 'CL3000i-Set 26 E', code: '7733701735', coolW: 2800, heatW: 2900 },
    { model: 'CL3000i-Set 35 E', code: '7733701736', coolW: 3600, heatW: 3800 },
    { model: 'CL3000i-Set 53 E', code: '7733701737', coolW: 5300, heatW: 5600 },
    { model: 'CL3000i-Set 70 E', code: '7733701738', coolW: 7000, heatW: 7300 },
  ];
  for (const item of monoSplits) {
    await prisma.product.upsert({
      where: { articleCode: item.code },
      update: {},
      create: {
        family: 'PAC_AIR_AIR_MONOSPLIT',
        brand: 'Bosch',
        range: 'Climate 3000i',
        model: item.model,
        commercialRef: item.model,
        articleCode: item.code,
        heatingPowerW: item.heatW,
        coolingPowerW: item.coolW,
        powerSupply: 'MONOPHASE',
        specifications: { labelEnergetique: 'A++ / A+', froidKw: item.coolW / 1000, chaudKw: item.heatW / 1000 },
        sourceDocument: SRC_BOSCH_CLIMATE,
        sourceVersion: '2024',
        active: true,
        notes:
          "Disponibilité commerciale 2026 à revalider avant production. Seules les configurations tarifées (3,5 kW et 5 kW) peuvent être chiffrées automatiquement.",
      },
    });
  }

  /** Climate 5000 M — groupes multi-split. Codes article VÉRIFIÉ DOCUMENT. */
  const multiSplits = [
    { model: 'CL5000M 41/2 E', code: '7733701932', maxUnits: 2, coolW: 4100, heatW: 4400 },
    { model: 'CL5000M 53/2 E', code: '7733701933', maxUnits: 2, coolW: 5300, heatW: 5600 },
    { model: 'CL5000M 62/3 E', code: '7733701934', maxUnits: 3, coolW: 6200, heatW: 6500 },
    { model: 'CL5000M 79/3 E', code: '7733701935', maxUnits: 3, coolW: 7900, heatW: 8200 },
    { model: 'CL5000M 82/4 E', code: '7733701936', maxUnits: 4, coolW: 8200, heatW: 8800 },
    { model: 'CL5000M 105/4 E', code: '7733701937', maxUnits: 4, coolW: 10600, heatW: 10600 },
    { model: 'CL5000M 125/5 E', code: '7733701938', maxUnits: 5, coolW: 12300, heatW: 12300 },
  ];
  for (const item of multiSplits) {
    await prisma.product.upsert({
      where: { articleCode: item.code },
      update: {},
      create: {
        family: 'PAC_AIR_AIR_GROUPE_EXTERIEUR',
        brand: 'Bosch',
        range: 'Climate 5000 M',
        model: item.model,
        commercialRef: item.model,
        articleCode: item.code,
        heatingPowerW: item.heatW,
        coolingPowerW: item.coolW,
        powerSupply: 'MONOPHASE',
        maxIndoorUnits: item.maxUnits,
        specifications: { alimentation: '230 V / 50 Hz', unitesInterieuresMax: item.maxUnits },
        sourceDocument: SRC_BOSCH_CLIMATE,
        sourceVersion: '2024',
        active: true,
        notes:
          `Unités intérieures compatibles : ${PARAM_REQUIS} — les références d'unités intérieures multi-split ne figurent pas dans le cahier des charges et doivent être saisies au catalogue avant tout chiffrage 2 à 5 splits.`,
      },
    });
  }

  console.log(
    `  Produits Bosch : ${airWater.length} Air/Eau + ${monoSplits.length} Climate 3000i + ${multiSplits.length} Climate 5000 M [VÉRIFIÉ DOCUMENT]`,
  );
  console.log(`  Unités intérieures Air/Eau : ${indoorAirWater.length} [VÉRIFIÉ DOCUMENT]`);
}

// ---------------------------------------------------------------------------
// 7. Paramètres de dimensionnement — volontairement VIDES
// ---------------------------------------------------------------------------
async function seedSizingParameters() {
  // Zones climatiques : les valeurs H1/H2/H3 proviennent du guide commercial
  // cité par le cahier des charges. Elles sont autorisées pour le
  // PRÉ-DIMENSIONNEMENT AIR/AIR uniquement, et explicitement INTERDITES comme
  // Tbase réglementaire pour la note Air/Eau (§10).
  const zones = [
    { code: 'H1', label: 'Zone H1 (pré-dimensionnement Air/Air)', tempDeciC: -90 },
    { code: 'H2', label: 'Zone H2 (pré-dimensionnement Air/Air)', tempDeciC: -60 },
    { code: 'H3', label: 'Zone H3 (pré-dimensionnement Air/Air)', tempDeciC: -30 },
  ];
  for (const zone of zones) {
    const existing = await prisma.climateBaseTemperature.findFirst({ where: { code: zone.code, active: true } });
    if (existing) continue;
    await prisma.climateBaseTemperature.create({
      data: {
        code: zone.code,
        label: zone.label,
        // Le rattachement département -> zone n'est pas fourni : à renseigner.
        departments: [],
        baseTempDeciC: zone.tempDeciC,
        technicallyValidated: false,
        sourceReference: SRC_MONKITSOLAIRE,
        allowedForAirWater: false,
        allowedForAirAir: true,
        validFrom: VALID_FROM,
        active: true,
      },
    });
  }

  // Table Tbase Air/Eau : AUCUNE valeur validée n'est fournie par le cahier des
  // charges. On crée une entrée vide pour que l'administrateur la renseigne.
  const airWaterTable = await prisma.climateBaseTemperature.findFirst({
    where: { code: 'TBASE_ENTREPRISE', active: true },
  });
  if (!airWaterTable) {
    await prisma.climateBaseTemperature.create({
      data: {
        code: 'TBASE_ENTREPRISE',
        label: `Table de température de base Air/Eau — ${PARAM_REQUIS}`,
        departments: [],
        baseTempDeciC: null,
        technicallyValidated: false,
        sourceReference:
          "À renseigner : table technique validée par l'entreprise, idéalement alignée sur NF EN 12831. Une zone H1/H2/H3 approximative n'est pas acceptable pour la note opposable.",
        allowedForAirWater: true,
        allowedForAirAir: false,
        validFrom: VALID_FROM,
        active: true,
      },
    });
  }

  // Coefficients de déperdition : AUCUNE valeur n'est fournie par le cahier des
  // charges. Les lignes sont créées vides et non validées.
  const levels = ['TRES_BONNE', 'BONNE', 'MOYENNE', 'FAIBLE', 'TRES_FAIBLE'] as const;
  const systems = ['AIR_EAU', 'AIR_AIR'] as const;
  let created = 0;
  for (const systemType of systems) {
    for (const level of levels) {
      const existing = await prisma.sizingCoefficient.findFirst({
        where: { systemType, insulationLevel: level, active: true },
      });
      if (existing) continue;
      await prisma.sizingCoefficient.create({
        data: {
          systemType,
          insulationLevel: level,
          coefficientMilli: null,
          technicallyValidated: false,
          sourceReference: `${PARAM_REQUIS} — coefficient G en W/(m³·K) à faire valider par le référent technique.`,
          validFrom: VALID_FROM,
          active: true,
        },
      });
      created += 1;
    }
  }
  console.log(`  Zones climatiques Air/Air : ${zones.length} ; table Tbase Air/Eau : 1 (vide)`);
  console.log(`  Coefficients de déperdition : ${created} lignes créées VIDES [${PARAM_REQUIS}]`);
}

// ---------------------------------------------------------------------------
// 8. Paramètres généraux
// ---------------------------------------------------------------------------
async function seedSettings() {
  const settings: Array<Prisma.SettingCreateManyInput> = [
    { key: 'QUOTE_VALIDITY_DAYS', label: 'Durée de validité du devis (jours)', category: 'DEVIS', type: 'INT', value: '25', description: 'Règle métier V1 : 25 jours à compter de la date d’émission.' },
    { key: 'CASH_PAYMENT_LIMIT_CENTS', label: 'Plafond de règlement en espèces (centimes)', category: 'PAIEMENT', type: 'INT', value: String(eur(1_000)), description: 'Règle métier : espèces uniquement pour un règlement inférieur à 1 000 €. À confirmer dans les CGV.', requiresValidation: true },
    { key: 'AIR_AIR_MARGIN_BPS', label: 'Marge de dimensionnement Air/Air (points de base)', category: 'DIMENSIONNEMENT', type: 'INT', value: '2000', description: 'Règle métier V1 : environ +20 % pour tenir compte de la baisse de performance au froid.' },
    { key: 'AIR_EAU_SAFETY_MARGIN_BPS', label: 'Marge de sécurité Air/Eau (points de base)', category: 'DIMENSIONNEMENT', type: 'INT', value: '0', description: `Aucune marge n’est définie par le cahier des charges. ${PARAM_REQUIS}.`, requiresValidation: true },
    { key: 'SIZING_COVERAGE_ALERT_BPS', label: 'Couverture minimale attendue du besoin (points de base)', category: 'DIMENSIONNEMENT', type: 'STRING', value: '', description: `Ex. 11000 pour 110 %. En dessous, le dimensionnement signale un résultat proche d’une limite nécessitant une expertise. Aucun seuil n’est défini par le cahier des charges : ${PARAM_REQUIS}.`, requiresValidation: true },
    { key: 'INDOOR_SETPOINT_DEFAULT_C', label: 'Température intérieure de consigne proposée par défaut (°C)', category: 'DIMENSIONNEMENT', type: 'STRING', value: '', description: `Non définie par le cahier des charges. ${PARAM_REQUIS} — tant qu’elle est vide, le commercial la saisit à chaque dimensionnement.`, requiresValidation: true },
    { key: 'MAINTENANCE_FIRST_REMINDER_YEAR', label: 'Année de premier rappel d’entretien', category: 'APRES_VENTE', type: 'INT', value: '4', description: 'Règle métier : aucune visite programmée pendant les 3 premières années ; rappel à partir du début de la 4e année.' },
    { key: 'MAINTENANCE_REMINDER_RECURRING', label: 'Rappel d’entretien annuel récurrent', category: 'APRES_VENTE', type: 'BOOLEAN', value: 'true', description: 'Puis rappel annuel.' },
    { key: 'INSTALL_LEAD_DAYS_MIN', label: 'Délai d’installation prévisionnel minimum (jours)', category: 'PLANNING', type: 'INT', value: '7', description: 'Projection J+7 lorsque le dossier le permet. Date PRÉVISIONNELLE, jamais garantie.' },
    { key: 'INSTALL_LEAD_DAYS_MAX', label: 'Délai d’installation prévisionnel maximum (jours)', category: 'PLANNING', type: 'INT', value: '10', description: 'Projection J+10 lorsque le dossier le permet. Date PRÉVISIONNELLE, jamais garantie.' },
    { key: 'WARRANTY_10Y_ENABLED', label: 'Afficher le bloc « Garantie commerciale 10 ans » sur le devis', category: 'CONTRACTUEL', type: 'BOOLEAN', value: 'false', description: 'VALIDATION CONTRACTUELLE REQUISE : ne peut être activé qu’après validation écrite du contrat (périmètre, pièces, main-d’œuvre, déplacement, exclusions, entretien).', requiresValidation: true },
    { key: 'COMPANY_NAME', label: 'Raison sociale', category: 'ENTREPRISE', type: 'STRING', value: 'Groupe FOURIER', description: 'Raison sociale complète (forme juridique comprise) à vérifier.' },
    { key: 'COMPANY_ADDRESS', label: 'Adresse du siège', category: 'ENTREPRISE', type: 'STRING', value: '', description: PARAM_REQUIS, requiresValidation: true },
    { key: 'COMPANY_SIRET', label: 'SIRET', category: 'ENTREPRISE', type: 'STRING', value: '', description: PARAM_REQUIS, requiresValidation: true },
    { key: 'COMPANY_PHONE', label: 'Téléphone', category: 'ENTREPRISE', type: 'STRING', value: '', description: PARAM_REQUIS, requiresValidation: true },
    { key: 'COMPANY_EMAIL', label: 'E-mail', category: 'ENTREPRISE', type: 'STRING', value: '', description: PARAM_REQUIS, requiresValidation: true },
    { key: 'COMPANY_RGE_LABEL', label: 'Qualification RGE', category: 'ENTREPRISE', type: 'STRING', value: '', description: `${PARAM_REQUIS} — aucune qualification RGE n’est pré-remplie par le CRM.`, requiresValidation: true },
    { key: 'PROSPECTION_URL_BASE', label: 'Adresse du simulateur imprimée dans les QR codes', category: 'PROSPECTION', type: 'STRING', value: '', description: 'Ex. : https://crm.votre-domaine.fr/eligibilite. Vide = adresse du serveur qui produit l’export.' },
    // Canal 8 — widget « coût du chauffage » (presse locale). Valeurs VIDES :
    // tant qu'une seule manque, le widget n'affiche aucun chiffre.
    ...([
      ['PROSPECTION_PRIX_FIOUL_EUR_L', 'Widget presse : prix du fioul domestique (€ TTC / litre)', 'Prix moyen TTC au litre pour une livraison domestique courante. Source à utiliser : SDES, base Pégase (prix des énergies, fioul domestique), dernier relevé publié. Indiquer la date du relevé dans « Widget presse : source des prix ».'],
      ['PROSPECTION_PRIX_GAZ_EUR_KWH', 'Widget presse : prix du gaz naturel (€ TTC / kWh)', 'Prix moyen TTC du kWh de gaz naturel pour un usage chauffage, hors abonnement. Source à utiliser : SDES, base Pégase (prix du gaz naturel aux ménages), dernier relevé publié. Même base (PCS) que le coefficient m³ → kWh.'],
      ['PROSPECTION_PRIX_GPL_EUR_KG', 'Widget presse : prix du GPL propane en citerne (€ TTC / kg)', 'Prix moyen TTC au kg du propane livré en citerne. Source à utiliser : SDES, base Pégase (prix du propane), dernier relevé publié.'],
      ['PROSPECTION_PRIX_ELEC_EUR_KWH', 'Widget presse : prix de l’électricité (€ TTC / kWh)', 'Prix moyen TTC du kWh d’électricité résidentiel, hors abonnement (sert au chauffage électrique actuel et à la PAC). Source à utiliser : SDES, base Pégase, ou tarif réglementé de vente en vigueur (CRE), avec la date.'],
      ['PROSPECTION_PCI_FIOUL_KWH_L', 'Widget presse : contenu énergétique du fioul (kWh / litre)', 'Valeur conventionnelle réglementaire du pouvoir calorifique du fioul domestique, en kWh par litre. Source à utiliser : coefficients de conversion de l’arrêté DPE (méthode 3CL) ou de la réglementation CEE en vigueur. Même base (PCI ou PCS) que le rendement de chaudière fioul.'],
      ['PROSPECTION_PCI_GAZ_KWH_M3', 'Widget presse : conversion du gaz naturel (kWh / m³)', 'Coefficient de conversion m³ → kWh, sur la même base que le prix au kWh (les factures de gaz sont établies en kWh PCS). Source à utiliser : coefficient publié par le gestionnaire de réseau (GRDF) pour la zone, ou valeur conventionnelle réglementaire. Le rendement de chaudière gaz doit être exprimé sur la même base.'],
      ['PROSPECTION_PCI_GPL_KWH_KG', 'Widget presse : contenu énergétique du propane (kWh / kg)', 'Valeur conventionnelle réglementaire du pouvoir calorifique du propane, en kWh par kg. Source à utiliser : coefficients de conversion de l’arrêté DPE (méthode 3CL) ou de la réglementation CEE en vigueur.'],
      ['PROSPECTION_RENDEMENT_CHAUDIERE_FIOUL', 'Widget presse : rendement saisonnier retenu pour une chaudière fioul existante (fraction décimale, pas en %)', 'Rendement moyen annuel d’une chaudière fioul en place, en fraction (et non en %). Source à utiliser : valeurs par défaut de la méthode 3CL du DPE selon l’âge et le type de chaudière ; choisir et justifier une valeur unique pour le widget.'],
      ['PROSPECTION_RENDEMENT_CHAUDIERE_GAZ', 'Widget presse : rendement saisonnier retenu pour une chaudière gaz existante (fraction décimale, pas en %)', 'Rendement moyen annuel d’une chaudière gaz en place, en fraction, sur la même base (PCS/PCI) que le coefficient m³ → kWh. Source à utiliser : valeurs par défaut de la méthode 3CL du DPE ; choisir et justifier une valeur unique.'],
      ['PROSPECTION_RENDEMENT_CHAUDIERE_GPL', 'Widget presse : rendement saisonnier retenu pour une chaudière GPL existante (fraction décimale, pas en %)', 'Rendement moyen annuel d’une chaudière propane en place, en fraction. Source à utiliser : valeurs par défaut de la méthode 3CL du DPE ; choisir et justifier une valeur unique.'],
      ['PROSPECTION_SCOP_PAC_AIR_EAU', 'Widget presse : SCOP retenu pour la PAC air/eau (nombre décimal)', 'Coefficient de performance saisonnier retenu pour l’estimation grand public. Source à utiliser : SCOP certifié (fiche Eurovent / Keymark, règlement UE 813/2013) des modèles posés par l’entreprise, en climat moyen et au régime de température des radiateurs visés ; retenir une valeur prudente.'],
      ['PROSPECTION_PRIX_SOURCE', 'Widget presse : source et date des prix affichées au lecteur', 'Texte affiché sous l’estimation, ex. « Prix moyens SDES – base Pégase, relevé de [mois année] ». Obligatoire : sans source affichée, le widget ne chiffre rien.'],
    ] as const).map(([key, label, description]) => ({
      key,
      label,
      category: 'PROSPECTION',
      type: 'STRING' as const,
      value: '',
      description: `${description} ${PARAM_REQUIS}.`,
      requiresValidation: true,
    })),
    { key: 'COMPANY_INSURANCE', label: 'Assurance décennale', category: 'ENTREPRISE', type: 'STRING', value: '', description: PARAM_REQUIS, requiresValidation: true },
    { key: 'COMPANY_LOGO_PATH', label: 'Logo utilisé sur les documents PDF', category: 'ENTREPRISE', type: 'STRING', value: 'public/logo-devis.png', description: 'Logo provisoire (texte « Groupe FOURIER ») : remplacez le fichier par le logo officiel. Chemin du fichier, relatif à la racine de l’application. Laisser vide pour n’afficher que la raison sociale.' },
    { key: 'VAT_RATE_BPS', label: 'Taux de TVA applicable (points de base)', category: 'DEVIS', type: 'STRING', value: '', description: `${PARAM_REQUIS} — TVA selon chantier, à faire valider (point BLOQUANT du cahier des charges §20).`, requiresValidation: true },
    { key: 'ENFORCE_OWNER_SCOPE', label: 'Un commercial ne voit que ses propres dossiers', category: 'SECURITE', type: 'BOOLEAN', value: 'true', description: 'Cloisonnement des dossiers par commercial.' },
  ];

  for (const setting of settings) {
    await prisma.setting.upsert({ where: { key: setting.key }, update: {}, create: setting });
  }
  console.log(`  Paramètres généraux : ${settings.length}`);
}

// ---------------------------------------------------------------------------
// 9. Textes commerciaux et contractuels versionnés
// ---------------------------------------------------------------------------
async function seedTexts() {
  const texts: Array<Omit<Prisma.TextTemplateCreateManyInput, 'validFrom'>> = [
    {
      code: 'MENTION_AIDES',
      label: 'Mention obligatoire sur les aides',
      content:
        "Aides estimatives sous réserve d'éligibilité, de validation des dossiers et des barèmes en vigueur.",
      requiresLegalValidation: false,
      active: true,
    },
    {
      code: 'MENTION_BONUS',
      label: 'Mention sur la remise commerciale',
      content:
        "La « Remise commerciale - Bonus écologique » est une remise accordée par l'entreprise. Elle ne constitue ni MaPrimeRénov', ni une prime CEE, ni une subvention publique, ni une aide de l'État.",
      requiresLegalValidation: false,
      active: true,
    },
    {
      code: 'PRESTATIONS_INCLUSES',
      label: 'Prestations incluses dans le prix',
      content: [
        'Fourniture du matériel',
        'Dépose de l’installation existante si nécessaire',
        'Pose',
        'Raccordements',
        'Accessoires nécessaires',
        'Mise en service',
        'Programmation et réglages',
        'Démonstration et explication du fonctionnement au client',
      ].join('\n'),
      requiresLegalValidation: false,
      active: true,
    },
    {
      code: 'BENEFICES_AIR_EAU',
      label: 'Bénéfices produit — Air/Eau (page 1 du devis)',
      content: [
        'Pompe à chaleur air/eau monobloc au fluide naturel R290',
        'Température de départ jusqu’à 75 °C',
        '70 °C de départ maintenus jusqu’à -10 °C extérieur',
        'Pilotage par interface UI 800 et application HomeCom Easy',
      ].join('\n'),
      requiresLegalValidation: false,
      active: true,
    },
    {
      code: 'BENEFICES_AIR_AIR',
      label: 'Bénéfices produit — Air/Air (page 1 du devis)',
      content: [
        'Chauffage et rafraîchissement par la même installation',
        'Classe énergétique A++ en froid / A+ en chaud',
        'Pilotage pièce par pièce',
        'Installation rapide, sans réseau hydraulique',
      ].join('\n'),
      requiresLegalValidation: false,
      active: true,
    },
    {
      code: 'GARANTIE_COMMERCIALE_10_ANS',
      label: 'Garantie commerciale 10 ans',
      content:
        "VALIDATION CONTRACTUELLE REQUISE — Le contenu de la garantie commerciale 10 ans (périmètre, pièces, main-d'œuvre, déplacement, exclusions, obligation d'entretien, articulation avec la garantie constructeur) n'a pas été fourni. Ce texte ne doit pas figurer sur un devis tant qu'il n'est pas validé par écrit. Ne jamais écrire « garantie Bosch 10 ans ».",
      requiresLegalValidation: true,
      active: false,
    },
    {
      code: 'CGV',
      label: 'Conditions générales de vente',
      content:
        "VALIDATION CONTRACTUELLE REQUISE — CGV, droit de rétractation, TVA applicable selon chantier, responsabilité sur les aides et traitement des données personnelles à faire valider juridiquement avant mise en production.",
      requiresLegalValidation: true,
      active: false,
    },
    {
      code: 'MENTIONS_LEGALES_DEVIS',
      label: 'Mentions légales obligatoires du devis',
      content:
        "VALIDATION CONTRACTUELLE REQUISE — Mentions obligatoires du devis à faire valider (identification de l'entreprise, assurance décennale, qualification RGE, droit de rétractation, modalités de règlement, juridiction).",
      requiresLegalValidation: true,
      active: false,
    },
    {
      code: 'ENTRETIEN_ANNUEL',
      label: 'Entretien annuel',
      content:
        "Option d'entretien annuel. Règle métier : aucune visite programmée pendant les 3 premières années ; un rappel est déclenché à partir du début de la 4e année suivant la mise en service, puis chaque année. Le périmètre contractuel de la prestation reste à définir (VALIDATION CONTRACTUELLE REQUISE). Cette règle est commerciale et ne constitue pas une obligation légale.",
      requiresLegalValidation: true,
      active: false,
    },
    {
      code: 'DATE_INSTALLATION_PREVISIONNELLE',
      label: 'Mention sur la date d’installation',
      content:
        "Date d'installation PRÉVISIONNELLE, communiquée à titre indicatif et sous réserve du traitement administratif du dossier et de la validation technique. Elle n'est pas garantie tant que ces conditions ne sont pas remplies.",
      requiresLegalValidation: false,
      active: true,
    },
  ];

  for (const text of texts) {
    const existing = await prisma.textTemplate.findFirst({ where: { code: text.code } });
    if (existing) continue;
    await prisma.textTemplate.create({ data: { ...text, validFrom: VALID_FROM, version: 1 } });
  }
  console.log(`  Textes versionnés : ${texts.length} (dont 4 en VALIDATION CONTRACTUELLE REQUISE)`);
}

async function main() {
  console.log('\nSeed CRM Groupe FOURIER V1\n');
  await seedUsers();
  await seedIncomeThresholds();
  await seedMpr();
  await seedCee();
  await seedPriceRules();
  await seedDiscount();
  await seedProducts();
  await seedSizingParameters();
  await seedSettings();
  await seedTexts();
  console.log('\nSeed terminé.\n');
  console.log('À RENSEIGNER avant toute utilisation en production :');
  console.log('  - Coefficients de déperdition et table Tbase Air/Eau (référent technique)');
  console.log('  - Opérateur / campagne / preuve du barème CEE');
  console.log('  - Contrat de garantie commerciale 10 ans, CGV, mentions légales, taux de TVA');
  console.log('  - Références des unités intérieures Climate 5000 M et des modules intérieurs Air/Eau');
  console.log('  - Coordonnées, SIRET, qualification RGE et assurance de l’entreprise\n');
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
