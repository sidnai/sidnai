/**
 * Estimation du coût annuel de chauffage, actuel et avec une PAC air/eau
 * (canal 8 : widget presse locale). Fonctions pures, montants en CENTIMES.
 *
 * AUCUN prix ni coefficient n'est codé ici. Tous viennent des paramètres
 * administrables de la catégorie PROSPECTION (prisma/seed.ts), à renseigner
 * avec leur source : prix moyens SDES / base Pégase, PCI conventionnels
 * réglementaires, rendement et SCOP retenus. Tant qu'un paramètre manque,
 * `lireParametresCoutChauffage` renvoie `complet: false` et le widget n'affiche
 * aucun chiffre.
 *
 * Méthode (volontairement simple, à expliquer telle quelle au lecteur) :
 *   1. énergie achetée (kWh) = quantité × PCI (électricité : kWh directement),
 *      ou, si le foyer donne sa facture, quantité = facture ÷ prix unitaire ;
 *   2. coût actuel = quantité × prix unitaire (gaz : kWh × prix au kWh) ;
 *   3. besoin de chaleur utile (kWh) = énergie achetée × rendement de l'appareil
 *      existant (électricité directe : 1, l'énergie électrique étant restituée
 *      intégralement en chaleur dans le logement) ;
 *   4. électricité de la PAC (kWh) = besoin utile ÷ SCOP retenu ;
 *   5. coût PAC = électricité PAC × prix de l'électricité.
 * Hors abonnements, entretien, eau chaude sanitaire distincte et aides.
 */

import type { Cents } from '@/lib/money';

export type EnergieWidget = 'FIOUL' | 'GAZ' | 'GPL' | 'ELECTRIQUE';

export const ENERGIES_WIDGET: Record<EnergieWidget, { libelle: string; unite: string; uniteLongue: string }> = {
  FIOUL: { libelle: 'Fioul', unite: 'L', uniteLongue: 'litres par an' },
  GAZ: { libelle: 'Gaz naturel', unite: 'm³', uniteLongue: 'm³ par an' },
  GPL: { libelle: 'GPL (propane)', unite: 'kg', uniteLongue: 'kg par an' },
  ELECTRIQUE: { libelle: 'Électricité (radiateurs)', unite: 'kWh', uniteLongue: 'kWh par an' },
};

/** Clés des paramètres (table Setting), toutes obligatoires. */
export const CLES_PARAMETRES = {
  prixFioulEurL: 'PROSPECTION_PRIX_FIOUL_EUR_L',
  prixGazEurKwh: 'PROSPECTION_PRIX_GAZ_EUR_KWH',
  prixGplEurKg: 'PROSPECTION_PRIX_GPL_EUR_KG',
  prixElecEurKwh: 'PROSPECTION_PRIX_ELEC_EUR_KWH',
  pciFioulKwhL: 'PROSPECTION_PCI_FIOUL_KWH_L',
  pciGazKwhM3: 'PROSPECTION_PCI_GAZ_KWH_M3',
  pciGplKwhKg: 'PROSPECTION_PCI_GPL_KWH_KG',
  rendementFioul: 'PROSPECTION_RENDEMENT_CHAUDIERE_FIOUL',
  rendementGaz: 'PROSPECTION_RENDEMENT_CHAUDIERE_GAZ',
  rendementGpl: 'PROSPECTION_RENDEMENT_CHAUDIERE_GPL',
  scopPac: 'PROSPECTION_SCOP_PAC_AIR_EAU',
  sourcePrix: 'PROSPECTION_PRIX_SOURCE',
} as const;

export interface ParametresCoutChauffage {
  /** Prix unitaires en MICRO-euros (1 € = 1 000 000) pour garder la précision du dixième de centime. */
  prixMicroEuros: Record<EnergieWidget, number>;
  /** kWh par unité d'achat (L, m³, kg ; 1 pour l'électricité). */
  kwhParUnite: Record<EnergieWidget, number>;
  /** Rendement de l'appareil existant (0 < r ≤ 1,2 sur PCI). */
  rendement: Record<EnergieWidget, number>;
  scop: number;
  /** Libellé de la source et de la date des prix, affiché sous le résultat. */
  sourcePrix: string;
}

export type LectureParametres =
  | { complet: true; parametres: ParametresCoutChauffage }
  | { complet: false; manquants: string[] };

/** Nombre décimal saisi à la française (« 1,234 » ou « 1.234 »). null si vide ou invalide. */
export function lireDecimal(brut: string | undefined | null): number | null {
  if (brut === undefined || brut === null) return null;
  const s = brut.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

/** Prix en €/unité (chaîne) → micro-euros entiers, sans passer par un flottant. */
export function prixEnMicroEuros(brut: string | undefined | null): number | null {
  if (brut === undefined || brut === null) return null;
  const s = brut.trim().replace(/\s/g, '').replace(',', '.').replace(/€/g, '');
  const m = /^(\d+)(?:\.(\d{1,6}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 1_000_000 + Number((m[2] ?? '').padEnd(6, '0'));
}

/** Valide et convertit les paramètres. Le moindre manque ⇒ `complet: false`. */
export function lireParametresCoutChauffage(valeurs: ReadonlyMap<string, string>): LectureParametres {
  const manquants: string[] = [];
  const prix = (cle: string) => {
    const v = prixEnMicroEuros(valeurs.get(cle));
    if (v === null || v <= 0) manquants.push(cle);
    return v ?? 0;
  };
  const coef = (cle: string, max: number) => {
    const v = lireDecimal(valeurs.get(cle));
    if (v === null || v <= 0 || v > max) manquants.push(cle);
    return v ?? 0;
  };
  const C = CLES_PARAMETRES;
  const prixMicroEuros = {
    FIOUL: prix(C.prixFioulEurL),
    GAZ: prix(C.prixGazEurKwh),
    GPL: prix(C.prixGplEurKg),
    ELECTRIQUE: prix(C.prixElecEurKwh),
  };
  const kwhParUnite = {
    FIOUL: coef(C.pciFioulKwhL, 100),
    GAZ: coef(C.pciGazKwhM3, 100),
    GPL: coef(C.pciGplKwhKg, 100),
    ELECTRIQUE: 1,
  };
  const rendement = {
    FIOUL: coef(C.rendementFioul, 1.2),
    GAZ: coef(C.rendementGaz, 1.2),
    GPL: coef(C.rendementGpl, 1.2),
    ELECTRIQUE: 1,
  };
  const scop = coef(C.scopPac, 10);
  const sourcePrix = valeurs.get(C.sourcePrix)?.trim() ?? '';
  if (!sourcePrix) manquants.push(C.sourcePrix);

  if (manquants.length > 0) return { complet: false, manquants };
  return { complet: true, parametres: { prixMicroEuros, kwhParUnite, rendement, scop, sourcePrix } };
}

export type SaisieConsommation =
  | { mode: 'QUANTITE'; quantite: number }
  | { mode: 'FACTURE'; factureCents: Cents };

export interface EntreeCoutChauffage {
  energie: EnergieWidget;
  saisie: SaisieConsommation;
  surfaceM2: number;
}

export interface ResultatCoutChauffage {
  /** Quantité achetée dans l'unité de l'énergie (L, m³, kg, kWh). */
  quantite: number;
  energieAcheteeKwh: number;
  besoinUtileKwh: number;
  electricitePacKwh: number;
  coutActuelCents: Cents;
  coutPacCents: Cents;
  /** Positif = économie estimée ; négatif = surcoût estimé. */
  ecartCents: Cents;
  /** Consommation actuelle ramenée à la surface (kWh achetés / m² / an), pour information. */
  kwhParM2: number;
}

export class SaisieInvalide extends Error {}

const coutCents = (quantite: number, prixMicro: number): Cents => Math.round((quantite * prixMicro) / 10_000);

export function estimerCoutChauffage(e: EntreeCoutChauffage, p: ParametresCoutChauffage): ResultatCoutChauffage {
  if (!Number.isFinite(e.surfaceM2) || e.surfaceM2 <= 0 || e.surfaceM2 > 2_000) {
    throw new SaisieInvalide('Surface invalide.');
  }
  const prix = p.prixMicroEuros[e.energie];
  // Le gaz s'achète au kWh mais se relève au compteur en m³ : la quantité
  // facturée est l'énergie, pas le volume.
  const uniteFacturee = e.energie === 'GAZ' ? p.kwhParUnite.GAZ : 1;
  let quantite: number;
  let coutActuelCents: Cents;
  if (e.saisie.mode === 'QUANTITE') {
    quantite = e.saisie.quantite;
    if (!Number.isFinite(quantite) || quantite <= 0) throw new SaisieInvalide('Consommation invalide.');
    coutActuelCents = coutCents(quantite * uniteFacturee, prix);
  } else {
    const f = e.saisie.factureCents;
    if (!Number.isInteger(f) || f <= 0) throw new SaisieInvalide('Montant de facture invalide.');
    coutActuelCents = f;
    quantite = (f * 10_000) / prix / uniteFacturee;
  }
  const energieAcheteeKwh = quantite * p.kwhParUnite[e.energie];
  const besoinUtileKwh = energieAcheteeKwh * p.rendement[e.energie];
  const electricitePacKwh = besoinUtileKwh / p.scop;
  const coutPacCents = coutCents(electricitePacKwh, p.prixMicroEuros.ELECTRIQUE);
  return {
    quantite,
    energieAcheteeKwh,
    besoinUtileKwh,
    electricitePacKwh,
    coutActuelCents,
    coutPacCents,
    ecartCents: coutActuelCents - coutPacCents,
    kwhParM2: energieAcheteeKwh / e.surfaceM2,
  };
}

// ------------------------------------------------------------------ affichage

/** Arrondi d'affichage à la dizaine d'euros (en centimes) : une estimation n'est pas un devis. */
export function arrondiDizaineEurosCents(cents: number): number {
  const r = Math.round(cents / 1000) * 1000;
  return r === 0 ? 0 : r; // pas de « -0 »
}

export type MessageEcart =
  | { type: 'ECONOMIE'; ecartArrondiCents: number }
  | { type: 'COMPARABLE' }
  | { type: 'SURCOUT' };

/**
 * Message d'écart du widget, décidé APRÈS arrondi : un écart qui s'arrondit à
 * 0 € s'affiche « Coûts comparables » (jamais « environ 0 € »).
 */
export function messageEcart(ecartCents: number): MessageEcart {
  const arrondi = arrondiDizaineEurosCents(ecartCents);
  if (arrondi === 0) return { type: 'COMPARABLE' };
  return arrondi > 0 ? { type: 'ECONOMIE', ecartArrondiCents: arrondi } : { type: 'SURCOUT' };
}
