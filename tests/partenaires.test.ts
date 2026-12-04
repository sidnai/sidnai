import { describe, expect, it } from 'vitest';
import {
  ALPHABET_CODE,
  CANAUX_LEAD,
  LONGUEUR_CODE,
  TYPES_PARTENAIRE,
  canalDuType,
  estOpportuniteSignee,
  genererCodePartenaire,
  genererCodeUnique,
  normaliserCode,
  ouACompleter,
  resoudreCanal,
  statsParPartenaire,
  texteKit,
  urlPartenaire,
} from '@/lib/prospection/partenaires';

/** Générateur pseudo-aléatoire déterministe (LCG) pour des tests reproductibles. */
function lcg(graine = 42): () => number {
  let x = graine;
  return () => {
    x = (x * 1664525 + 1013904223) % 2 ** 32;
    return x / 2 ** 32;
  };
}

describe('génération du code partenaire', () => {
  it('produit un code court, en majuscules, sans caractère ambigu', () => {
    const alea = lcg();
    for (let i = 0; i < 2000; i++) {
      const code = genererCodePartenaire(alea);
      expect(code).toHaveLength(LONGUEUR_CODE);
      expect(code).toMatch(/^[A-Z2-9]+$/);
      expect(code).not.toMatch(/[01OIL]/);
    }
  });

  it("l'alphabet exclut 0, O, 1, I et L", () => {
    for (const c of '0O1IL') expect(ALPHABET_CODE).not.toContain(c);
    expect(new Set(ALPHABET_CODE).size).toBe(ALPHABET_CODE.length);
  });

  it('reste dans l’alphabet aux bornes de l’aléa', () => {
    expect(genererCodePartenaire(() => 0)).toBe('AAAAAA');
    expect(genererCodePartenaire(() => 0.999999999)).toBe('999999');
  });

  it('les tirages sont variés', () => {
    const alea = lcg(7);
    const codes = new Set(Array.from({ length: 1000 }, () => genererCodePartenaire(alea)));
    expect(codes.size).toBe(1000);
  });

  it('relance le tirage en cas de collision et échoue après trop d’essais', () => {
    const pris = new Set(['AAAAAA']);
    const valeurs = [0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
    let i = 0;
    const code = genererCodeUnique((c) => pris.has(c), () => valeurs[i++] ?? 0.5);
    expect(code).not.toBe('AAAAAA');
    expect(() => genererCodeUnique(() => true, lcg(), 3)).toThrow();
  });

  it('normalise un code saisi', () => {
    expect(normaliserCode(' ab-c d2 ')).toBe('ABCD2');
    expect(normaliserCode('')).toBeNull();
    expect(normaliserCode(null)).toBeNull();
    expect(normaliserCode('<script>')).toBeNull();
    expect(normaliserCode('ab')).toBeNull();
  });
});

describe('résolution du canal', () => {
  it('le champ caché valide prime', () => {
    expect(resoudreCanal({ canalChamp: 'THERMOGRAPHIE', typePartenaire: 'CSE', codeZone: 'Z1' })).toBe('THERMOGRAPHIE');
  });

  it('un champ invalide est ignoré', () => {
    expect(resoudreCanal({ canalChamp: 'N_IMPORTE_QUOI', typePartenaire: 'RAMONEUR' })).toBe('PARTENAIRE');
    expect(resoudreCanal({ canalChamp: '' })).toBe('SITE');
  });

  it('déduit le canal du type de partenaire', () => {
    expect(resoudreCanal({ typePartenaire: 'CLIENT_PARRAIN' })).toBe('PARRAINAGE');
    expect(resoudreCanal({ typePartenaire: 'CSE' })).toBe('CSE');
    expect(resoudreCanal({ typePartenaire: 'ASSOCIATION' })).toBe('ASSOCIATION');
    for (const t of ['DISTRIBUTEUR_FIOUL', 'RAMONEUR', 'CHAUFFAGISTE', 'PRESSE', 'COLLECTIVITE', 'AUTRE'] as const) {
      expect(canalDuType(t)).toBe('PARTENAIRE');
    }
  });

  it('le partenaire prime sur le code zone', () => {
    expect(resoudreCanal({ typePartenaire: 'RAMONEUR', codeZone: 'Z1' })).toBe('PARTENAIRE');
  });

  it('code zone seul : COURRIER_DPE ; rien : SITE', () => {
    expect(resoudreCanal({ codeZone: '69-ABC' })).toBe('COURRIER_DPE');
    expect(resoudreCanal({})).toBe('SITE');
  });

  it('accepte toutes les valeurs de l’énumération', () => {
    for (const c of CANAUX_LEAD) expect(resoudreCanal({ canalChamp: c })).toBe(c);
  });
});

describe('lien partenaire', () => {
  it('ajoute ?p= à la base', () => {
    expect(urlPartenaire('https://exemple.fr/eligibilite/', 'ABC234')).toBe('https://exemple.fr/eligibilite?p=ABC234');
    expect(urlPartenaire('https://exemple.fr/e?x=1', 'ABC234')).toBe('https://exemple.fr/e?x=1&p=ABC234');
  });
});

describe('parrainage', () => {
  it('un client est signé à partir du statut SIGNE', () => {
    expect(estOpportuniteSignee('SIGNE')).toBe(true);
    expect(estOpportuniteSignee('INSTALLE')).toBe(true);
    expect(estOpportuniteSignee('DEVIS_ENVOYE')).toBe(false);
    expect(estOpportuniteSignee('PERDU')).toBe(false);
    expect(estOpportuniteSignee('ANNULE')).toBe(false);
  });
});

describe('statistiques par partenaire', () => {
  it('compte demandes, qualifiées (dont signées) et signées', () => {
    const s = statsParPartenaire([
      { partenaireId: 'a', status: 'NOUVEAU', nombre: 3 },
      { partenaireId: 'a', status: 'QUALIFIE', nombre: 2 },
      { partenaireId: 'a', status: 'SIGNE', nombre: 1 },
      { partenaireId: 'b', status: 'NON_ELIGIBLE', nombre: 4 },
      { partenaireId: null, status: 'SIGNE', nombre: 9 },
    ]);
    expect(s.get('a')).toEqual({ demandes: 6, qualifiees: 3, signees: 1 });
    expect(s.get('b')).toEqual({ demandes: 4, qualifiees: 0, signees: 0 });
    expect(s.size).toBe(2);
  });
});

describe('textes du kit', () => {
  const INTERDITS = [/gratuit/i, /1\s?€/, /€/, /euro/i, /\banah\b/i, /maprimer/i, /france r[ée]nov/i, /\bÉtat\b/, /minist/i, /\bCEE\b/];

  it('aucun texte ne promet la gratuité, un montant ou un organisme public', () => {
    for (const type of TYPES_PARTENAIRE) {
      const t = texteKit(type);
      const tout = [t.titre, t.sousTitre, ...t.etapes, ...t.mentions].join(' ');
      for (const motif of INTERDITS) expect(tout, `${type} : ${motif}`).not.toMatch(motif);
    }
  });

  it('titres adaptés au type', () => {
    expect(texteKit('RAMONEUR').titre).toBe('Votre chaudière a plus de 15 ans ?');
    expect(texteKit('CSE').titre).toMatch(/^Avantage salarié : /);
  });

  it('association : mention de protection obligatoire', () => {
    expect(texteKit('ASSOCIATION').mentions).toContain(
      'Aucune signature lors d’un premier rendez-vous ; délai de rétractation de 14 jours.',
    );
    expect(texteKit('RAMONEUR').mentions).toHaveLength(0);
  });

  it('ni le client parrain ni une collectivité ne sont nommés sur le kit', () => {
    expect(texteKit('CLIENT_PARRAIN').afficherPartenaire).toBe(false);
    expect(texteKit('COLLECTIVITE').afficherPartenaire).toBe(false);
    expect(texteKit('RAMONEUR').afficherPartenaire).toBe(true);
  });

  it('paramètre vide : « à compléter »', () => {
    expect(ouACompleter(null)).toBe('à compléter');
    expect(ouACompleter('  ')).toBe('à compléter');
    expect(ouACompleter('123')).toBe('123');
  });
});
