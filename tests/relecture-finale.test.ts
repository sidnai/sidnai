import { describe, expect, it } from 'vitest';
import {
  MAX_SUGGESTIONS_OPPOSITION,
  MESSAGE_URL_SIMULATEUR_MANQUANTE,
  adressesExportVague,
  baseQrImpression,
  bilanVague,
  lignesBilanVague,
  origineDepuisEntetes,
  requeteSuggestionsOpposition,
  type AdresseExport,
} from '@/lib/prospection/crm';
import {
  LIMITE_RAPPELS_TELEPHONE,
  MESSAGE_TROP_DE_DEMANDES,
  PLAFOND_GLOBAL_RAPPELS,
  autoriserDemandeRappel,
  creerLimiteursRappel,
  ipClient,
  proxyDeConfiance,
} from '@/lib/prospection/anti-abus';
import { champsRenseignes, journalModificationPartenaire, nomParrain } from '@/lib/prospection/partenaires';
import { lireFiltresAcheteurs, sansVague, whereAcheteurs } from '@/app/(app)/prospection/acheteurs/filtres';

const adr = (p: Partial<AdresseExport> & { cle: string }): AdresseExport => ({
  adresse: `${p.cle} rue X`,
  codePostal: '23000',
  commune: 'Guéret',
  codeZone: null,
  vagueRue: null,
  vagueDirecte: null,
  ...p,
});

describe('point 1 — une maison ne reçoit qu’un courrier', () => {
  it('« sans vague » exige aussi que la RUE soit sans vague', () => {
    expect(sansVague).toEqual({ vagueId: null, OR: [{ codeZone: null }, { zone: { vagueId: null } }] });
    const w = whereAcheteurs(lireFiltresAcheteurs({ affectation: 'LIBRES' }));
    expect(w).toMatchObject({ source: 'ACHAT_DVF', vagueId: null, OR: [{ codeZone: null }, { zone: { vagueId: null } }] });
    const a = whereAcheteurs(lireFiltresAcheteurs({ affectation: 'AFFECTEES' }));
    expect(a.AND).toEqual([{ OR: [{ vagueId: { not: null } }, { zone: { vagueId: { not: null } } }] }]);
  });

  it('export : une adresse une seule fois, code de la rue prioritaire', () => {
    const a = adr({ cle: 'a', codeZone: 'Z1', vagueRue: 'V', vagueDirecte: 'V' });
    const res = adressesExportVague('V', [a, a, adr({ cle: 'b', vagueDirecte: 'V' })], new Set(), 'DVF-V');
    expect(res.lignes.map((l) => [l.cle, l.code, l.directe])).toEqual([
      ['a', 'Z1', false],
      ['b', 'DVF-V', true],
    ]);
  });

  it('export : adresse d’une rue de la vague déjà affectée directement à une AUTRE vague → exclue', () => {
    const res = adressesExportVague(
      'V',
      [adr({ cle: 'a', codeZone: 'Z1', vagueRue: 'V', vagueDirecte: 'W' }), adr({ cle: 'b', codeZone: 'Z1', vagueRue: 'V' })],
      new Set(),
      'DVF-V',
    );
    expect(res.lignes.map((l) => l.cle)).toEqual(['b']);
    expect(res.ecarteesAutreVague).toBe(1);
  });

  it('export : liste d’opposition écartée', () => {
    const res = adressesExportVague('V', [adr({ cle: 'a', vagueDirecte: 'V' }), adr({ cle: 'b', vagueDirecte: 'V' })], new Set(['a']), 'DVF-V');
    expect(res.lignes.map((l) => l.cle)).toEqual(['b']);
    expect(res.ecarteesOpposition).toBe(1);
  });
});

describe('points 7 et 8 — bilan avec adresses directes', () => {
  const zones = [{ codeZone: 'Z1', logements: 10, envois: null }];
  it('rue virtuelle DVF-<id>, un courrier par adresse directe', () => {
    const l = lignesBilanVague(zones, { code: 'DVF-V', nombre: 5, figees: null });
    expect(l).toHaveLength(2);
    const b = bilanVague(l, [
      { codeZone: 'DVF-V', status: 'NOUVEAU' },
      { codeZone: 'Z1', status: 'QUALIFIE', signee: true },
    ]);
    expect(b.envois).toBe(15);
    expect(b.reponses).toBe(2);
    expect(b.signes).toBe(1);
  });
  it('envois directs figés à la distribution', () => {
    const l = lignesBilanVague(zones, { code: 'DVF-V', nombre: 2, figees: 7 });
    expect(bilanVague(l, []).envois).toBe(17);
    expect(lignesBilanVague(zones, { code: 'DVF-V', nombre: 0, figees: null })).toHaveLength(1);
  });
});

describe('point 3 — origine derrière un proxy et URL du simulateur', () => {
  const h = (o: Record<string, string>) => (n: string) => o[n] ?? null;
  it('x-forwarded-host et x-forwarded-proto (première valeur)', () => {
    expect(origineDepuisEntetes(h({ host: '127.0.0.1:3990', 'x-forwarded-host': 'crm.exemple.fr, interne', 'x-forwarded-proto': 'https' }))).toBe(
      'https://crm.exemple.fr',
    );
    expect(origineDepuisEntetes(h({ host: 'localhost:3990' }))).toBe('http://localhost:3990');
    expect(origineDepuisEntetes(h({ host: 'crm.exemple.fr' }))).toBe('https://crm.exemple.fr');
  });
  it('en-têtes non conformes ignorés', () => {
    expect(origineDepuisEntetes(h({ host: 'localhost:3990', 'x-forwarded-host': 'evil.fr/<script>', 'x-forwarded-proto': 'javascript' }))).toBe(
      'http://localhost:3990',
    );
  });
  it('production sans paramètre : erreur ; développement : repli sur l’origine', () => {
    expect(baseQrImpression('', 'https://crm.exemple.fr', true)).toEqual({ base: null, erreur: MESSAGE_URL_SIMULATEUR_MANQUANTE });
    expect(baseQrImpression(null, 'http://localhost:3990', false)).toEqual({ base: 'http://localhost:3990/eligibilite', erreur: null });
    expect(baseQrImpression(' https://sim.exemple.fr ', 'x', true)).toEqual({ base: 'https://sim.exemple.fr', erreur: null });
    expect(MESSAGE_URL_SIMULATEUR_MANQUANTE).toContain('Administration → Paramètres');
  });
});

describe('point 4 — limiteur sans IP falsifiable', () => {
  it('les en-têtes d’IP ne sont lus qu’avec TRUST_PROXY=1', () => {
    expect(proxyDeConfiance('1')).toBe(true);
    expect(proxyDeConfiance('')).toBe(false);
    expect(proxyDeConfiance(undefined)).toBe(false);
    expect(proxyDeConfiance('true')).toBe(false);
    expect(ipClient('1.2.3.4', '5.6.7.8', false)).toBeNull();
    expect(ipClient('1.2.3.4', '5.6.7.8', true)).toBe('5.6.7.8');
    expect(ipClient(null, null, true)).toBeNull();
  });

  it('3 demandes par heure et par téléphone normalisé', () => {
    expect(LIMITE_RAPPELS_TELEPHONE).toBe(3);
    const l = creerLimiteursRappel();
    const t = 1_000_000;
    for (const tel of ['06 12 34 56 78', '+33612345678', '06.12.34.56.78']) {
      expect(autoriserDemandeRappel(l, { ip: null, telephone: tel }, t)).toBe(true);
    }
    expect(autoriserDemandeRappel(l, { ip: null, telephone: '0612345678' }, t + 1)).toBe(false);
    expect(autoriserDemandeRappel(l, { ip: null, telephone: '0700000000' }, t + 1)).toBe(true);
    expect(autoriserDemandeRappel(l, { ip: null, telephone: '0612345678' }, t + 3_600_001)).toBe(true);
  });

  it('plafond global de 300 demandes par heure', () => {
    expect(PLAFOND_GLOBAL_RAPPELS).toBe(300);
    const l = creerLimiteursRappel();
    const t = 5_000_000;
    for (let i = 0; i < 300; i++) {
      expect(autoriserDemandeRappel(l, { ip: null, telephone: `06${String(i).padStart(8, '0')}` }, t + i)).toBe(true);
    }
    expect(autoriserDemandeRappel(l, { ip: null, telephone: '0799999999' }, t + 400)).toBe(false);
    // le refus global ne consomme pas le quota du numéro
    expect(l.telephone.compte('0799999999', t + 400)).toBe(0);
    expect(MESSAGE_TROP_DE_DEMANDES).toBe('Trop de demandes, réessayez plus tard.');
  });

  it('avec un proxy de confiance : 10 par heure et par IP', () => {
    const l = creerLimiteursRappel();
    for (let i = 0; i < 10; i++) expect(autoriserDemandeRappel(l, { ip: '1.2.3.4', telephone: `0600000${String(i).padStart(3, '0')}` }, i)).toBe(true);
    expect(autoriserDemandeRappel(l, { ip: '1.2.3.4', telephone: '0611111111' }, 20)).toBe(false);
  });
});

describe('points 5 et 11 — partenaires', () => {
  it('nom neutre du parrain', () => {
    expect(nomParrain('AB12CD')).toBe('Parrain AB12CD');
  });

  it('journal : coordonnées modifiées listées sans leurs valeurs', () => {
    const avant = { nom: 'Mairie', telephone: '0102030405', email: 'a@b.fr', contactNom: 'M. X', adresse: '1 rue', conditions: 'A', notes: null, conventionSigneeLe: null };
    const apres = { nom: 'Mairie de Y', telephone: '0607080910', email: 'a@b.fr', contactNom: 'Mme Z', adresse: '1 rue', conditions: 'A', notes: 'note', conventionSigneeLe: null };
    const j = journalModificationPartenaire(avant, apres);
    expect(j.before).toEqual({ nom: 'Mairie' });
    expect(j.after).toEqual({ nom: 'Mairie de Y', champsModifies: ['telephone', 'contactNom', 'notes'] });
    const texte = JSON.stringify(j);
    for (const v of ['0102030405', '0607080910', 'M. X', 'Mme Z', 'a@b.fr', 'note"']) expect(texte).not.toContain(v);
  });

  it('dates comparées par valeur ; création : champs renseignés sans valeurs', () => {
    const d = new Date('2026-01-01');
    expect(journalModificationPartenaire({ conventionSigneeLe: d }, { conventionSigneeLe: new Date('2026-01-01') })).toEqual({ before: {}, after: {} });
    expect(champsRenseignes({ telephone: '0102030405', email: null, contactNom: '' })).toEqual({ coordonneesRenseignees: ['telephone'] });
  });
});

describe('point 12 — aide à la saisie de l’opposition', () => {
  it('motifs normalisés : saisie entière puis numéro et voie ; code postal repéré', () => {
    expect(requeteSuggestionsOpposition('12, rue Jean-Jaurès 59234 Lourches')).toEqual({
      codePostal: '59234',
      motifs: ['12 rue jean jaures 59234 lourches', '12 rue jean jaures'],
    });
    expect(requeteSuggestionsOpposition('Jaurès')).toEqual({ codePostal: null, motifs: ['jaures'] });
    expect(requeteSuggestionsOpposition('a').motifs).toEqual([]);
    expect(MAX_SUGGESTIONS_OPPOSITION).toBe(10);
  });
});
