import { describe, expect, it } from 'vitest';
import { departementDepuisCodePostal, estIleDeFrance, pdlValide } from '@/lib/geo';

describe('Déduction du département depuis le code postal', () => {
  it('gère les codes métropolitains courants', () => {
    expect(departementDepuisCodePostal('69003')).toBe('69');
    expect(departementDepuisCodePostal('75015')).toBe('75');
    expect(departementDepuisCodePostal('01000')).toBe('01');
  });

  it('distingue la Corse-du-Sud et la Haute-Corse', () => {
    expect(departementDepuisCodePostal('20000')).toBe('2A');
    expect(departementDepuisCodePostal('20199')).toBe('2A');
    expect(departementDepuisCodePostal('20200')).toBe('2B');
  });

  it('gère les départements et régions d’outre-mer', () => {
    expect(departementDepuisCodePostal('97400')).toBe('974');
    expect(departementDepuisCodePostal('97110')).toBe('971');
  });

  it('refuse un code postal invalide plutôt que d’en deviner un', () => {
    expect(departementDepuisCodePostal('6900')).toBeNull();
    expect(departementDepuisCodePostal('ABCDE')).toBeNull();
  });
});

describe('Zone Île-de-France', () => {
  it('reconnaît les huit départements franciliens', () => {
    for (const dep of ['75', '77', '78', '91', '92', '93', '94', '95']) {
      expect(estIleDeFrance(dep)).toBe(true);
    }
  });

  it('exclut le reste du territoire', () => {
    for (const dep of ['69', '13', '2A', '974', '59']) {
      expect(estIleDeFrance(dep)).toBe(false);
    }
    expect(estIleDeFrance(null)).toBe(false);
  });
});

describe('PDL / PRM', () => {
  it('valide un numéro à 14 chiffres', () => {
    expect(pdlValide('12345678901234')).toBe(true);
    expect(pdlValide('1234 5678 9012 34')).toBe(true);
  });

  it('signale un format inattendu sans bloquer la vente', () => {
    expect(pdlValide('123')).toBe(false);
  });
});
