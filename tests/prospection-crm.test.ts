import { describe, expect, it } from 'vitest';
import { baseUrlQr, bilanVague, cleAdresse, normaliserAdresse, transitionVagueAutorisee, urlQr, vagueModifiable } from '@/lib/prospection/crm';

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

  it('choisit la base de l’URL du QR code', () => {
    expect(baseUrlQr(' https://crm.exemple.fr/eligibilite ', 'http://localhost:3000')).toBe('https://crm.exemple.fr/eligibilite');
    expect(baseUrlQr('', 'http://localhost:3000/')).toBe('http://localhost:3000/eligibilite');
  });

  it('encadre le cycle de vie d’une vague', () => {
    expect(transitionVagueAutorisee('BROUILLON', 'VALIDEE')).toBe(true);
    expect(transitionVagueAutorisee('BROUILLON', 'DISTRIBUEE')).toBe(false);
    expect(transitionVagueAutorisee('VALIDEE', 'BROUILLON')).toBe(true);
    expect(transitionVagueAutorisee('CLOTUREE', 'BROUILLON')).toBe(false);
    expect(vagueModifiable('VALIDEE')).toBe(true);
    expect(vagueModifiable('DISTRIBUEE')).toBe(false);
  });

  it('compte une demande signée via son dossier', () => {
    const b = bilanVague([{ codeZone: 'A', logements: 10, envois: null }], [{ codeZone: 'A', status: 'QUALIFIE', signee: true }]);
    expect(b.signes).toBe(1);
    expect(b.qualifies).toBe(1);
  });
});
