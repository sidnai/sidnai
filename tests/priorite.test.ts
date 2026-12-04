import { describe, expect, it } from 'vitest';
import {
  calculerPriorite,
  echeanceRappel,
  estEnRetard,
  estJourOuvre,
  familleChauffage,
  paques,
  verdictDepuisDemande,
} from '@/lib/prospection/priorite';

// Dates construites en heure locale : le calcul est en heure locale du serveur.
const le = (a: number, m: number, j: number, h = 10, min = 0) => new Date(a, m - 1, j, h, min);

describe('calculerPriorite', () => {
  const base = { profil: 'BLEU', chauffage: 'CHAUDIERE_FIOUL', verdict: 'CIBLE', canal: 'COURRIER_DPE' } as const;

  it('reste entre 0 et 100 et vaut 0 hors cible', () => {
    expect(calculerPriorite(base)).toBeGreaterThan(0);
    expect(calculerPriorite(base)).toBeLessThanOrEqual(100);
    expect(calculerPriorite({ ...base, verdict: 'HORS_CIBLE' })).toBe(0);
    expect(calculerPriorite({ ...base, verdict: 'HORS_CIBLE', canal: 'PARRAINAGE' })).toBe(0);
  });

  it('classe les profils : Bleu > Jaune > autres', () => {
    const p = (profil: 'BLEU' | 'JAUNE' | 'VIOLET' | 'ROSE') => calculerPriorite({ ...base, profil });
    expect(p('BLEU')).toBeGreaterThan(p('JAUNE'));
    expect(p('JAUNE')).toBeGreaterThan(p('VIOLET'));
    expect(p('JAUNE')).toBeGreaterThan(p('ROSE'));
  });

  it('classe les énergies : fioul > GPL/charbon > gaz > électrique > autres', () => {
    const p = (chauffage: string) => calculerPriorite({ ...base, chauffage });
    const ordre = [p('CHAUDIERE_FIOUL'), p('GPL'), p('CHAUDIERE_GAZ'), p('ELECTRIQUE'), p('CHAUDIERE_BOIS')];
    for (let i = 1; i < ordre.length; i++) expect(ordre[i - 1]).toBeGreaterThan(ordre[i]!);
    expect(p('Charbon')).toBe(p('GPL'));
    expect(p('propane')).toBe(p('GPL'));
  });

  it('CIBLE > A_ETUDIER', () => {
    expect(calculerPriorite(base)).toBeGreaterThan(calculerPriorite({ ...base, verdict: 'A_ETUDIER' }));
  });

  it('parrainage et partenaire légèrement au-dessus, sans renverser un critère métier', () => {
    const courrier = calculerPriorite(base);
    const parrainage = calculerPriorite({ ...base, canal: 'PARRAINAGE' });
    const partenaire = calculerPriorite({ ...base, canal: 'PARTENAIRE' });
    expect(parrainage).toBeGreaterThan(courrier);
    expect(partenaire).toBeGreaterThan(courrier);
    expect(parrainage - courrier).toBeLessThan(5);
    // Un Jaune parrainé reste derrière un Bleu venu par courrier (même énergie, même verdict).
    expect(calculerPriorite({ ...base, profil: 'JAUNE', canal: 'PARRAINAGE' })).toBeLessThan(courrier);
    // Un gaz parrainé reste derrière un GPL par courrier.
    expect(calculerPriorite({ ...base, chauffage: 'CHAUDIERE_GAZ', canal: 'PARRAINAGE' })).toBeLessThan(
      calculerPriorite({ ...base, chauffage: 'GPL' }),
    );
  });

  it('reconnaît les familles de chauffage', () => {
    expect(familleChauffage('Chaudière fioul')).toBe('FIOUL');
    expect(familleChauffage('Électrique')).toBe('ELECTRIQUE');
    expect(familleChauffage('POMPE_A_CHALEUR')).toBe('AUTRE');
  });

  it('reconstitue le verdict des demandes stockées', () => {
    const d = { profilEstime: 'BLEU', proprietaireOccupant: true, maison: true, existingHeating: 'CHAUDIERE_FIOUL' } as const;
    expect(verdictDepuisDemande(d)).toBe('CIBLE');
    expect(verdictDepuisDemande({ ...d, existingHeating: 'ELECTRIQUE' })).toBe('A_ETUDIER');
    expect(verdictDepuisDemande({ ...d, profilEstime: 'ROSE' })).toBe('HORS_CIBLE');
    expect(verdictDepuisDemande({ ...d, maison: false })).toBe('HORS_CIBLE');
  });
});

describe('Pâques (Butcher) et jours fériés', () => {
  it('calcule Pâques', () => {
    expect(paques(2024)).toEqual({ mois: 3, jour: 31 });
    expect(paques(2025)).toEqual({ mois: 4, jour: 20 });
    expect(paques(2026)).toEqual({ mois: 4, jour: 5 });
    expect(paques(2027)).toEqual({ mois: 3, jour: 28 });
    expect(paques(2038)).toEqual({ mois: 4, jour: 25 });
  });

  it('reconnaît les jours fériés fixes et mobiles', () => {
    expect(estJourOuvre(le(2027, 3, 29))).toBe(false); // lundi de Pâques 2027
    expect(estJourOuvre(le(2027, 5, 6))).toBe(false); // Ascension 2027
    expect(estJourOuvre(le(2027, 5, 17))).toBe(false); // lundi de Pentecôte 2027
    expect(estJourOuvre(le(2026, 5, 1))).toBe(false); // 1er mai
    expect(estJourOuvre(le(2026, 7, 14))).toBe(false);
    expect(estJourOuvre(le(2026, 12, 25))).toBe(false);
    expect(estJourOuvre(le(2026, 12, 7))).toBe(true); // lundi ordinaire
    expect(estJourOuvre(le(2026, 12, 5))).toBe(false); // samedi
  });
});

describe('echeanceRappel : 48 h ouvrées', () => {
  it('en semaine : deux jours ouvrés plus tard, même heure', () => {
    expect(echeanceRappel(le(2026, 12, 7, 14, 30))).toEqual(le(2026, 12, 9, 14, 30));
  });

  it('saute le week-end', () => {
    expect(echeanceRappel(le(2026, 12, 4, 15))).toEqual(le(2026, 12, 8, 15)); // vendredi → mardi
    expect(echeanceRappel(le(2026, 12, 3, 9))).toEqual(le(2026, 12, 7, 9)); // jeudi → lundi
  });

  it('une demande du samedi court à partir du lundi 0 h', () => {
    expect(echeanceRappel(le(2026, 12, 5, 11))).toEqual(le(2026, 12, 9, 0)); // fin de mardi
  });

  it('saute le lundi de Pâques 2027', () => {
    expect(echeanceRappel(le(2027, 3, 26, 10))).toEqual(le(2027, 3, 31, 10)); // ven. → mer.
    expect(echeanceRappel(le(2027, 3, 28, 10))).toEqual(le(2027, 4, 1, 0)); // dimanche de Pâques
  });

  it('saute le 1er mai', () => {
    // Jeudi 30 avril 2026 : vendredi 1er mai férié, puis week-end.
    expect(echeanceRappel(le(2026, 4, 30, 10))).toEqual(le(2026, 5, 5, 10));
    // Jeudi 29 avril 2027 → samedi 1er mai : sans effet, vendredi puis lundi.
    expect(echeanceRappel(le(2027, 4, 29, 10))).toEqual(le(2027, 5, 3, 10));
  });

  it('saute l’Ascension', () => {
    // Mercredi 13 mai 2026 : jeudi 14 (Ascension) férié → vendredi 15, lundi 18.
    expect(echeanceRappel(le(2026, 5, 13, 10))).toEqual(le(2026, 5, 18, 10));
  });

  it('signale le retard des seules demandes nouvelles', () => {
    const maintenant = le(2026, 12, 10);
    expect(estEnRetard({ status: 'NOUVEAU', rappelAvant: le(2026, 12, 9) }, maintenant)).toBe(true);
    expect(estEnRetard({ status: 'RAPPELE', rappelAvant: le(2026, 12, 9) }, maintenant)).toBe(false);
    expect(estEnRetard({ status: 'NOUVEAU', rappelAvant: le(2026, 12, 11) }, maintenant)).toBe(false);
    expect(estEnRetard({ status: 'NOUVEAU', rappelAvant: null }, maintenant)).toBe(false);
  });
});
