import { describe, expect, it } from 'vitest';
import { decouperNom, estConvertible, lireFiltreStatut } from '@/app/(app)/prospects/conversion';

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
