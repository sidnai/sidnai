/**
 * Pré-qualification du simulateur public (fonction pure).
 *
 * Le verdict est une ESTIMATION sur déclaration. Il sert à décider s'il faut
 * rappeler la personne, jamais à lui promettre une aide : le profil est
 * confirmé sur l'avis d'imposition, puis le montant par le barème CEE validé.
 */

import { classifyIncomeProfile } from '@/lib/engines/aids';
import type { IncomeProfile, IncomeThresholdRow } from '@/lib/engines/types';
import type { Cents } from '@/lib/money';

export type Chauffage =
  | 'CHAUDIERE_FIOUL'
  | 'CHAUDIERE_GAZ'
  | 'CHAUDIERE_GPL'
  | 'CHAUDIERE_CHARBON'
  | 'ELECTRIQUE'
  | 'CHAUDIERE_BOIS'
  | 'POMPE_A_CHALEUR'
  | 'AUTRE';

/** Chauffages fossiles : verdict CIBLE possible (fioul, gaz, GPL / propane, charbon). */
export const CHAUFFAGES_FOSSILES: readonly string[] = ['CHAUDIERE_FIOUL', 'CHAUDIERE_GAZ', 'CHAUDIERE_GPL', 'CHAUDIERE_CHARBON'];

export function estChauffageFossile(chauffage: string): boolean {
  return CHAUFFAGES_FOSSILES.includes(chauffage);
}

export interface ReponsesSimulateur {
  peopleCount: number;
  rfrCents: Cents;
  ileDeFrance: boolean;
  proprietaireOccupant: boolean;
  maison: boolean;
  chauffage: Chauffage;
}

export type Verdict = 'CIBLE' | 'A_ETUDIER' | 'HORS_CIBLE';

export interface ResultatSimulateur {
  verdict: Verdict;
  profil: IncomeProfile;
  raisons: string[];
}

const LIBELLE_PROFIL: Record<IncomeProfile, string> = {
  BLEU: 'revenus très modestes',
  JAUNE: 'revenus modestes',
  VIOLET: 'revenus intermédiaires',
  ROSE: 'revenus supérieurs',
};

export function libelleProfil(p: IncomeProfile): string {
  return LIBELLE_PROFIL[p];
}

export function evaluerSimulateur(r: ReponsesSimulateur, plafonds: readonly IncomeThresholdRow[]): ResultatSimulateur {
  const { profile, warnings } = classifyIncomeProfile(
    { peopleCount: r.peopleCount, taxableIncomeCents: r.rfrCents, ileDeFrance: r.ileDeFrance },
    plafonds,
  );
  const raisons: string[] = [];
  if (warnings.some((w) => w.level === 'BLOQUANT')) {
    return { verdict: 'A_ETUDIER', profil: profile, raisons: ['Barème de ressources indisponible : un conseiller vérifiera votre situation.'] };
  }

  const fossile = estChauffageFossile(r.chauffage);
  const modeste = profile === 'BLEU' || profile === 'JAUNE';
  if (!r.proprietaireOccupant) raisons.push("L'offre s'adresse aux propriétaires qui occupent leur logement.");
  if (!r.maison) raisons.push("L'offre concerne les maisons individuelles.");
  if (r.chauffage === 'POMPE_A_CHALEUR') raisons.push('Votre logement est déjà équipé d’une pompe à chaleur.');
  if (!modeste) raisons.push(`D'après le revenu indiqué, votre foyer relèverait des ${LIBELLE_PROFIL[profile]}.`);

  if (raisons.length > 0) return { verdict: 'HORS_CIBLE', profil: profile, raisons };
  if (!fossile) {
    return {
      verdict: 'A_ETUDIER',
      profil: profile,
      raisons: ['Votre mode de chauffage actuel demande une étude : un conseiller vous indiquera la solution adaptée.'],
    };
  }
  return { verdict: 'CIBLE', profil: profile, raisons: [] };
}
