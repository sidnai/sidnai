import { describe, expect, it } from 'vitest';
import { bilanVague, cleAdresse, normaliserAdresse, urlQr } from '@/lib/prospection/crm';

describe('module Prospection du CRM', () => {
  it('normalise les adresses avant empreinte', () => {
    expect(normaliserAdresse('  12, Rue de l’Église  90000 Belfort ')).toBe('12 rue de l eglise 90000 belfort');
    expect(cleAdresse('12 rue de l’Église 90000 BELFORT')).toBe(cleAdresse('12, Rue de l Eglise, 90000 Belfort'));
    expect(cleAdresse('12 rue de l’Église')).not.toBe(cleAdresse('14 rue de l’Église'));
    expect(cleAdresse('x')).toHaveLength(40);
  });

  it('construit l’URL du QR code', () => {
    expect(urlQr('https://crm.exemple.fr/eligibilite/', 'Z90052-885OJP')).toBe('https://crm.exemple.fr/eligibilite?z=Z90052-885OJP');
    expect(urlQr('', 'Z1')).toBeNull();
    expect(urlQr(null, 'Z1')).toBeNull();
  });

  it('calcule le bilan d’une vague', () => {
    const zones = [
      { codeZone: 'A', logements: 40, envois: null },
      { codeZone: 'B', logements: 10, envois: 60 },
    ];
    const demandes = [
      { codeZone: 'A', status: 'NOUVEAU' },
      { codeZone: 'A', status: 'SIGNE' },
      { codeZone: 'B', status: 'QUALIFIE' },
      { codeZone: 'C', status: 'SIGNE' },
      { codeZone: null, status: 'SIGNE' },
    ];
    expect(bilanVague(zones, demandes)).toEqual({
      envois: 100,
      reponses: 3,
      qualifies: 2,
      signes: 1,
      tauxReponse: 3,
      tauxSignature: 1,
    });
    expect(bilanVague([], demandes).tauxReponse).toBeNull();
  });
});
