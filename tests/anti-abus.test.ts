import { describe, expect, it } from 'vitest';
import {
  FENETRE_LIMITE_MS,
  LIMITE_SOUMISSIONS,
  MESSAGE_TROP_DE_DEMANDES,
  creerLimiteur,
  debutFenetreDoublon,
  estDoublonRecent,
  ipDepuisEnTetes,
  normaliserTelephone,
} from '@/lib/prospection/anti-abus';

describe('normaliserTelephone', () => {
  it('ramène les écritures courantes à une seule forme', () => {
    for (const t of ['06 12 34 56 78', '06.12.34.56.78', '06-12-34-56-78', '+33 6 12 34 56 78', '0033612345678', ' 0612345678 ']) {
      expect(normaliserTelephone(t), t).toBe('0612345678');
    }
  });

  it('vide → null', () => {
    expect(normaliserTelephone('')).toBeNull();
    expect(normaliserTelephone(null)).toBeNull();
    expect(normaliserTelephone(' - ')).toBeNull();
  });
});

describe('doublons sur 30 jours', () => {
  const maintenant = new Date('2026-12-04T12:00:00Z');
  const jours = (n: number) => new Date(maintenant.getTime() - n * 86_400_000);

  it('fenêtre de 30 jours', () => {
    expect(debutFenetreDoublon(maintenant).toISOString()).toBe('2026-11-04T12:00:00.000Z');
    expect(estDoublonRecent(jours(1), maintenant)).toBe(true);
    expect(estDoublonRecent(jours(30), maintenant)).toBe(true);
    expect(estDoublonRecent(jours(31), maintenant)).toBe(false);
    expect(estDoublonRecent(null, maintenant)).toBe(false);
  });
});

describe('ipDepuisEnTetes', () => {
  it('prend la première adresse de x-forwarded-for', () => {
    expect(ipDepuisEnTetes('203.0.113.7, 10.0.0.1')).toBe('10.0.0.1'); // première entrée falsifiable : on prend celle du proxy
    expect(ipDepuisEnTetes('1.2.3.4, 10.0.0.1', '198.51.100.9')).toBe('198.51.100.9');
    expect(ipDepuisEnTetes(' 2001:db8::1 ')).toBe('2001:db8::1');
  });
  it('repli sur x-real-ip, sinon « inconnue »', () => {
    expect(ipDepuisEnTetes(null, '198.51.100.2')).toBe('198.51.100.2');
    expect(ipDepuisEnTetes('', '')).toBe('inconnue');
    expect(ipDepuisEnTetes(undefined)).toBe('inconnue');
  });
});

describe('limite de débit (en mémoire)', () => {
  it('10 soumissions par heure et par IP, puis refus', () => {
    expect(LIMITE_SOUMISSIONS).toBe(10);
    expect(FENETRE_LIMITE_MS).toBe(3_600_000);
    const l = creerLimiteur();
    const t0 = 1_000_000;
    for (let i = 0; i < 10; i++) expect(l.autoriser('1.2.3.4', t0 + i)).toBe(true);
    expect(l.autoriser('1.2.3.4', t0 + 100)).toBe(false);
    expect(l.compte('1.2.3.4', t0 + 100)).toBe(10);
    // Une autre IP n'est pas concernée.
    expect(l.autoriser('5.6.7.8', t0 + 100)).toBe(true);
  });

  it('fenêtre glissante : de nouveau autorisé une heure après', () => {
    const l = creerLimiteur({ max: 2, fenetreMs: 1000 });
    expect(l.autoriser('a', 0)).toBe(true);
    expect(l.autoriser('a', 500)).toBe(true);
    expect(l.autoriser('a', 900)).toBe(false);
    expect(l.autoriser('a', 1000)).toBe(true); // la soumission de t=0 est sortie de la fenêtre
    expect(l.autoriser('a', 1100)).toBe(false);
  });

  it('mémoire bornée', () => {
    const l = creerLimiteur({ max: 1, fenetreMs: 10_000, maxCles: 2 });
    l.autoriser('a', 0);
    l.autoriser('b', 0);
    l.autoriser('c', 0); // « a » est oublié
    expect(l.compte('a', 1)).toBe(0);
    expect(l.compte('c', 1)).toBe(1);
  });

  it('message de refus', () => {
    expect(MESSAGE_TROP_DE_DEMANDES).toBe('Trop de demandes, réessayez plus tard.');
  });
});
