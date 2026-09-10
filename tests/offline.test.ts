import { beforeEach, describe, expect, it, vi } from 'vitest';

/** localStorage minimal, pour tester la file d'attente hors navigateur. */
class StockageLocal {
  private donnees = new Map<string, string>();
  getItem(cle: string) {
    return this.donnees.get(cle) ?? null;
  }
  setItem(cle: string, valeur: string) {
    this.donnees.set(cle, valeur);
  }
  removeItem(cle: string) {
    this.donnees.delete(cle);
  }
  clear() {
    this.donnees.clear();
  }
}

vi.stubGlobal('window', { localStorage: new StockageLocal() });

const {
  empiler,
  operationsEnAttente,
  retirer,
  synchroniser,
  marquerEchec,
  operationsBloquees,
  enregistrerBrouillonLocal,
  lireBrouillon,
  effacerBrouillon,
  MAX_TENTATIVES,
} = await import('@/lib/offline/file-attente');

beforeEach(() => {
  (window.localStorage as unknown as StockageLocal).clear();
});

describe("File d'attente hors connexion", () => {
  it('conserve les opérations dans l’ordre de saisie', () => {
    empiler('Customer', 'update', { firstName: 'Camille' });
    empiler('Property', 'update', { heatedAreaM2: 120 });

    const file = operationsEnAttente();
    expect(file).toHaveLength(2);
    expect(file[0]!.entity).toBe('Customer');
    expect(file[1]!.entity).toBe('Property');
  });

  it('attribue un identifiant unique à chaque opération', () => {
    const a = empiler('Customer', 'update', {});
    const b = empiler('Customer', 'update', {});
    expect(a.clientOpId).not.toBe(b.clientOpId);
  });

  it('rejoue les opérations et vide la file au succès', async () => {
    empiler('Customer', 'update', { firstName: 'Camille' });
    empiler('Property', 'update', { heatedAreaM2: 120 });

    const envoyees: string[] = [];
    const resultat = await synchroniser(async (operation) => {
      envoyees.push(operation.entity);
    });

    expect(resultat).toEqual({ succes: 2, echecs: 0 });
    expect(envoyees).toEqual(['Customer', 'Property']);
    expect(operationsEnAttente()).toHaveLength(0);
  });

  it("s'arrête au premier échec pour préserver l'ordre", async () => {
    empiler('A', 'update', {});
    empiler('B', 'update', {});

    const resultat = await synchroniser(async () => {
      throw new Error('Réseau indisponible');
    });

    expect(resultat.succes).toBe(0);
    expect(resultat.echecs).toBe(1);
    // Les deux opérations sont conservées : rien n'est perdu.
    expect(operationsEnAttente()).toHaveLength(2);
    expect(operationsEnAttente()[0]!.derniereErreur).toBe('Réseau indisponible');
  });

  it('ne perd jamais une opération bloquée, il la signale', () => {
    const operation = empiler('A', 'update', {});
    for (let i = 0; i < MAX_TENTATIVES; i += 1) {
      marquerEchec(operation.clientOpId, 'Erreur serveur');
    }
    expect(operationsEnAttente()).toHaveLength(1);
    expect(operationsBloquees()).toHaveLength(1);
  });

  it('ne crée pas de doublon quand une opération est retirée deux fois', () => {
    const operation = empiler('A', 'update', {});
    retirer(operation.clientOpId);
    retirer(operation.clientOpId);
    expect(operationsEnAttente()).toHaveLength(0);
  });
});

describe('Brouillon de rendez-vous', () => {
  it('conserve et restitue les valeurs saisies', () => {
    enregistrerBrouillonLocal({
      opportuniteId: 'opp-1',
      etape: 'LOGEMENT',
      valeurs: { heatedAreaM2: 120, insulationLevel: 'MOYENNE' },
    });

    const brouillon = lireBrouillon('opp-1');
    expect(brouillon?.etape).toBe('LOGEMENT');
    expect(brouillon?.valeurs.heatedAreaM2).toBe(120);
    expect(brouillon?.enregistreLe).toBeDefined();
  });

  it('isole les brouillons par dossier', () => {
    enregistrerBrouillonLocal({ opportuniteId: 'opp-1', etape: 'CLIENT', valeurs: { a: 1 } });
    enregistrerBrouillonLocal({ opportuniteId: 'opp-2', etape: 'AIDES', valeurs: { b: 2 } });

    expect(lireBrouillon('opp-1')?.etape).toBe('CLIENT');
    expect(lireBrouillon('opp-2')?.etape).toBe('AIDES');
  });

  it('efface un brouillon sans toucher aux autres', () => {
    enregistrerBrouillonLocal({ opportuniteId: 'opp-1', etape: 'CLIENT', valeurs: {} });
    enregistrerBrouillonLocal({ opportuniteId: 'opp-2', etape: 'CLIENT', valeurs: {} });

    effacerBrouillon('opp-1');
    expect(lireBrouillon('opp-1')).toBeNull();
    expect(lireBrouillon('opp-2')).not.toBeNull();
  });
});
