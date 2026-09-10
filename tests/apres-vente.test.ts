import { describe, expect, it } from 'vitest';
import { dateRappelEntretien } from '@/lib/server/apres-vente';

describe("Rappels d'entretien annuel", () => {
  const miseEnService = new Date('2026-09-15T00:00:00.000Z');

  it('ne programme aucun rappel avant la 4e année', () => {
    // La règle métier prévoit le premier rappel au début de la 4e année :
    // année 4 = mise en service + 3 ans.
    const premier = dateRappelEntretien(miseEnService, 4);
    expect(premier.getFullYear()).toBe(2029);
    expect(premier.getTime()).toBeGreaterThan(miseEnService.getTime());
  });

  it('reconduit le rappel chaque année ensuite', () => {
    expect(dateRappelEntretien(miseEnService, 5).getFullYear()).toBe(2030);
    expect(dateRappelEntretien(miseEnService, 6).getFullYear()).toBe(2031);
  });

  it("conserve le jour et le mois de la mise en service", () => {
    const rappel = dateRappelEntretien(miseEnService, 4);
    expect(rappel.getMonth()).toBe(miseEnService.getMonth());
    expect(rappel.getDate()).toBe(miseEnService.getDate());
  });

  it('reste cohérent si le premier rappel est reparamétré', () => {
    // La première année de rappel est un paramètre : année 2 = +1 an.
    expect(dateRappelEntretien(miseEnService, 2).getFullYear()).toBe(2027);
    expect(dateRappelEntretien(miseEnService, 1).getFullYear()).toBe(2026);
  });
});
