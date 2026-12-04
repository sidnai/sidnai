import { describe, expect, it } from 'vitest';
import {
  FILTRES_STATUT,
  TRI_DEMANDES,
  decouperNom,
  decouperPage,
  estConvertible,
  lireFiltreStatut,
  whereNonRetard,
  whereRetard,
} from '@/app/(app)/prospects/conversion';
import { estEnRetard } from '@/lib/prospection/priorite';

describe('decouperNom', () => {
  it('prend le dernier mot comme nom de famille', () => {
    expect(decouperNom('Jean Dupont')).toEqual({ firstName: 'Jean', lastName: 'Dupont' });
    expect(decouperNom('  Marie   Claire  Martin ')).toEqual({ firstName: 'Marie Claire', lastName: 'Martin' });
  });
  it('reconnaît le nom en majuscules quel que soit son ordre', () => {
    expect(decouperNom('DUPONT Jean')).toEqual({ firstName: 'Jean', lastName: 'DUPONT' });
    expect(decouperNom('Anne LE GALL')).toEqual({ firstName: 'Anne', lastName: 'LE GALL' });
    expect(decouperNom('Hélène DUPRÉ-NOËL')).toEqual({ firstName: 'Hélène', lastName: 'DUPRÉ-NOËL' });
  });
  it('tout en majuscules : dernier mot', () => {
    expect(decouperNom('JEAN DUPONT')).toEqual({ firstName: 'JEAN', lastName: 'DUPONT' });
  });
  it('un seul mot : nom de famille, prénom à compléter', () => {
    expect(decouperNom('Dupont')).toEqual({ firstName: '', lastName: 'Dupont' });
    expect(decouperNom('   ')).toEqual({ firstName: '', lastName: '' });
  });
});

describe('estConvertible', () => {
  const base = { status: 'NOUVEAU', opportunityId: null, convertiLe: null };
  it('refuse les demandes déjà converties, en opposition ou non éligibles', () => {
    expect(estConvertible(base)).toBe(true);
    expect(estConvertible({ ...base, status: 'RAPPELE' })).toBe(true);
    expect(estConvertible({ ...base, opportunityId: 'x' })).toBe(false);
    expect(estConvertible({ ...base, convertiLe: new Date() })).toBe(false);
    expect(estConvertible({ ...base, status: 'OPPOSITION' })).toBe(false);
    expect(estConvertible({ ...base, status: 'NON_ELIGIBLE' })).toBe(false);
  });
});

describe('lireFiltreStatut', () => {
  it('par défaut « à traiter », valeurs inconnues ignorées', () => {
    expect(lireFiltreStatut(undefined)).toBe('a_traiter');
    expect(lireFiltreStatut('n_importe_quoi')).toBe('a_traiter');
    expect(lireFiltreStatut('toString')).toBe('a_traiter');
    expect(lireFiltreStatut('tous')).toBe('tous');
    expect(lireFiltreStatut('QUALIFIE')).toBe('QUALIFIE');
  });
});

describe('filtre « En retard » et tri des demandes', () => {
  const maintenant = new Date('2026-12-10T10:00:00Z');

  it('filtre en_retard : statut NOUVEAU et échéance dépassée', () => {
    expect(lireFiltreStatut('en_retard')).toBe('en_retard');
    expect(FILTRES_STATUT.en_retard.statuts).toEqual(['NOUVEAU']);
    expect(whereRetard(maintenant)).toEqual({ status: 'NOUVEAU', rappelAvant: { lt: maintenant } });
  });

  it('whereNonRetard est le complément exact de estEnRetard (y compris échéance vide)', () => {
    // Évaluation à la main des deux filtres sur des cas représentatifs.
    const evalNonRetard = (p: { status: string; rappelAvant: Date | null }) =>
      whereNonRetard(maintenant).OR.some((c) =>
        'status' in c
          ? p.status !== 'NOUVEAU'
          : c.rappelAvant === null
            ? p.rappelAvant === null
            : !!p.rappelAvant && p.rappelAvant.getTime() >= maintenant.getTime(),
      );
    const avant = new Date('2026-12-09T10:00:00Z');
    const apres = new Date('2026-12-11T10:00:00Z');
    for (const status of ['NOUVEAU', 'RAPPELE', 'QUALIFIE']) {
      for (const rappelAvant of [avant, apres, null]) {
        const p = { status, rappelAvant };
        expect(evalNonRetard(p), `${status} ${rappelAvant?.toISOString()}`).toBe(!estEnRetard(p, maintenant));
      }
    }
  });

  it('tri total : priorité, ancienneté, puis id', () => {
    expect(TRI_DEMANDES).toEqual([{ priorite: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }]);
  });

  it('découpe la page entre retards (en tête) et autres', () => {
    expect(decouperPage(1, 50, 3)).toEqual({ enTete: { skip: 0, take: 3 }, reste: { skip: 0, take: 47 } });
    expect(decouperPage(1, 50, 0)).toEqual({ enTete: { skip: 0, take: 0 }, reste: { skip: 0, take: 50 } });
    expect(decouperPage(1, 50, 120)).toEqual({ enTete: { skip: 0, take: 50 }, reste: { skip: 0, take: 0 } });
    expect(decouperPage(3, 50, 120)).toEqual({ enTete: { skip: 100, take: 20 }, reste: { skip: 0, take: 30 } });
    expect(decouperPage(4, 50, 120)).toEqual({ enTete: { skip: 120, take: 0 }, reste: { skip: 30, take: 50 } });
  });
});
