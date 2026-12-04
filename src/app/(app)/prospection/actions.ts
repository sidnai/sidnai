'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { Prisma } from '@prisma/client';
import { departementDepuisCodePostal } from '@/lib/geo';
import {
  MAX_SUGGESTIONS_OPPOSITION,
  cleAdresse,
  requeteSuggestionsOpposition,
  transitionVagueAutorisee,
  vagueModifiable,
} from '@/lib/prospection/crm';
import { compterDirectes } from '@/lib/server/bilan-vagues';
import { lireFiltres, whereZones } from './commun';

async function utilisateur() {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  return user;
}

/** Chemin de retour interne uniquement (pas de redirection ouverte). */
function retourSur(valeur: FormDataEntryValue | null, defaut: string): string {
  const v = typeof valeur === 'string' ? valeur : '';
  return v.startsWith('/prospection') && !v.startsWith('//') ? v : defaut;
}

function avecMessage(chemin: string, message: string): string {
  const [base, requete = ''] = chemin.split('?');
  const s = new URLSearchParams(requete);
  s.set('message', message);
  return `${base}?${s.toString()}`;
}

function revaliderTout() {
  revalidatePath('/prospection', 'layout');
}

/**
 * Adresses des rues `codes` déjà affectées directement à une AUTRE vague que
 * `vagueId`. Règle retenue (la plus simple et la plus sûre) : elles restent
 * dans leur vague d'affectation directe et sont EXCLUES de l'export
 * d'adresses de cette vague-ci (voir adressesExportVague) ; on se contente
 * d'en avertir l'utilisateur au moment de l'ajout de la rue.
 */
async function dejaAffecteesAilleurs(codes: string[], vagueId: string): Promise<number> {
  if (codes.length === 0) return 0;
  return prisma.adresseProspection.count({ where: { codeZone: { in: codes }, vagueId: { not: null }, NOT: { vagueId } } });
}

function avertissementAilleurs(n: number): string {
  return n > 0
    ? ` ${n.toLocaleString('fr-FR')} adresse(s) de ces rues sont déjà affectées directement à une autre vague : elles restent dans celle-ci et sont exclues de l’export d’adresses de cette vague.`
    : '';
}

async function vagueOuverte(vagueId: string) {
  const vague = await prisma.vague.findUnique({ where: { id: vagueId }, select: { id: true, nom: true, statut: true } });
  if (!vague) throw new Error('Vague introuvable.');
  if (!vagueModifiable(vague.statut)) throw new Error('Cette vague est déjà distribuée : ses rues ne sont plus modifiables.');
  return vague;
}

// ------------------------------------------------------------------- rues

const schemaGroupe = z.object({
  operation: z.enum(['AJOUTER', 'EXCLURE', 'A_TRAITER']),
  vagueId: z.string().optional(),
  codes: z.array(z.string().min(1).max(40)).min(1, 'Aucune rue cochée.').max(500),
});

/** Action groupée sur les rues cochées de la liste. Les rues distribuées ne sont jamais touchées. */
export async function actionGroupeeZones(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const retour = retourSur(formData.get('retour'), '/prospection/zones');
  const parse = schemaGroupe.safeParse({
    operation: formData.get('operation'),
    vagueId: formData.get('vagueId') || undefined,
    codes: formData.getAll('codes'),
  });
  if (!parse.success) redirect(avecMessage(retour, parse.error.issues[0]?.message ?? 'Saisie invalide.'));
  const { operation, vagueId, codes } = parse.data;
  const cible = { codeZone: { in: codes }, statut: { not: 'DISTRIBUEE' as const } };

  let n = 0;
  if (operation === 'AJOUTER') {
    if (!vagueId) redirect(avecMessage(retour, 'Choisissez une vague.'));
    const vague = await vagueOuverte(vagueId);
    n = (await prisma.zoneProspection.updateMany({ where: cible, data: { vagueId: vague.id, statut: 'PLANIFIEE' } })).count;
    const ailleurs = await dejaAffecteesAilleurs(codes, vague.id);
    await audit({ userId: user.id, action: 'PROSPECTION_ZONES_VAGUE', entity: 'Vague', entityId: vague.id, after: { codes, ajoutees: n, adressesDejaAilleurs: ailleurs } });
    revaliderTout();
    redirect(avecMessage(retour, `${n.toLocaleString('fr-FR')} rue(s) mise(s) à jour.${avertissementAilleurs(ailleurs)}`));
  } else {
    const statut = operation === 'EXCLURE' ? 'EXCLUE' : 'A_TRAITER';
    n = (await prisma.zoneProspection.updateMany({ where: cible, data: { statut, vagueId: null } })).count;
    await audit({ userId: user.id, action: 'PROSPECTION_ZONES_STATUT', entity: 'ZoneProspection', after: { codes, statut, modifiees: n } });
  }
  revaliderTout();
  redirect(avecMessage(retour, `${n.toLocaleString('fr-FR')} rue(s) mise(s) à jour.`));
}

const schemaPremieres = z.object({
  vagueId: z.string().min(1, 'Choisissez une vague.'),
  nombre: z.coerce.number().int().min(1).max(500),
});

/** Ajoute à la vague les N premières rues « à traiter » du filtre courant, par potentiel décroissant. */
export async function ajouterPremieresRues(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const retour = retourSur(formData.get('retour'), '/prospection/zones');
  const parse = schemaPremieres.safeParse({ vagueId: formData.get('vagueId'), nombre: formData.get('nombre') });
  if (!parse.success) redirect(avecMessage(retour, parse.error.issues[0]?.message ?? 'Saisie invalide.'));
  const vague = await vagueOuverte(parse.data.vagueId);
  const filtres = lireFiltres({
    departement: String(formData.get('departement') ?? ''),
    q: String(formData.get('q') ?? ''),
    scoreMin: String(formData.get('scoreMin') ?? ''),
  });
  const zones = await prisma.zoneProspection.findMany({
    where: { ...whereZones(filtres), statut: 'A_TRAITER', vagueId: null },
    orderBy: { potentiel: 'desc' },
    take: parse.data.nombre,
    select: { codeZone: true },
  });
  const codes = zones.map((z) => z.codeZone);
  const n = (
    await prisma.zoneProspection.updateMany({
      where: { codeZone: { in: codes }, statut: 'A_TRAITER' },
      data: { vagueId: vague.id, statut: 'PLANIFIEE' },
    })
  ).count;
  const ailleurs = await dejaAffecteesAilleurs(codes, vague.id);
  await audit({
    userId: user.id,
    action: 'PROSPECTION_ZONES_VAGUE',
    entity: 'Vague',
    entityId: vague.id,
    after: { filtres, codes, ajoutees: n, adressesDejaAilleurs: ailleurs },
  });
  revaliderTout();
  redirect(avecMessage(retour, `${n.toLocaleString('fr-FR')} rue(s) ajoutée(s) à « ${vague.nom} ».${avertissementAilleurs(ailleurs)}`));
}

const schemaZone = z.object({
  codeZone: z.string().min(1).max(40),
  statut: z.enum(['A_TRAITER', 'EXCLUE']),
});

/** Statut d'une rue depuis sa fiche (retire la rue de sa vague si elle n'est pas distribuée). */
export async function changerStatutZone(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const { codeZone, statut } = schemaZone.parse(Object.fromEntries(formData));
  const avant = await prisma.zoneProspection.findUniqueOrThrow({ where: { codeZone }, select: { statut: true, vagueId: true } });
  if (avant.statut === 'DISTRIBUEE') throw new Error('Rue déjà distribuée : statut non modifiable.');
  await prisma.zoneProspection.update({ where: { codeZone }, data: { statut, vagueId: null } });
  await audit({ userId: user.id, action: 'PROSPECTION_ZONE_STATUT', entity: 'ZoneProspection', entityId: codeZone, before: avant, after: { statut } });
  revaliderTout();
}

const schemaEnvois = z.object({
  codeZone: z.string().min(1).max(40),
  envois: z.union([z.literal(''), z.coerce.number().int().min(0).max(100000)]),
});

/** Nombre de courriers réellement distribués dans la rue (vide = nombre de maisons cibles). */
export async function enregistrerEnvois(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const p = schemaEnvois.parse(Object.fromEntries(formData));
  const envois = p.envois === '' ? null : p.envois;
  const avant = await prisma.zoneProspection.findUniqueOrThrow({ where: { codeZone: p.codeZone }, select: { envois: true } });
  await prisma.zoneProspection.update({ where: { codeZone: p.codeZone }, data: { envois } });
  await audit({ userId: user.id, action: 'PROSPECTION_ZONE_ENVOIS', entity: 'ZoneProspection', entityId: p.codeZone, before: avant, after: { envois } });
  revaliderTout();
}

const schemaZoneVague = z.object({ codeZone: z.string().min(1).max(40), vagueId: z.string().min(1) });

/** Ajoute une seule rue à une vague (depuis sa fiche). */
export async function ajouterZoneAVague(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const { codeZone, vagueId } = schemaZoneVague.parse(Object.fromEntries(formData));
  const vague = await vagueOuverte(vagueId);
  const n = (
    await prisma.zoneProspection.updateMany({
      where: { codeZone, statut: { not: 'DISTRIBUEE' } },
      data: { vagueId: vague.id, statut: 'PLANIFIEE' },
    })
  ).count;
  const ailleurs = await dejaAffecteesAilleurs([codeZone], vague.id);
  await audit({
    userId: user.id,
    action: 'PROSPECTION_ZONES_VAGUE',
    entity: 'Vague',
    entityId: vague.id,
    after: { codes: [codeZone], ajoutees: n, adressesDejaAilleurs: ailleurs },
  });
  revaliderTout();
}

/** Retire une rue d'une vague non distribuée : elle redevient « à traiter ». */
export async function retirerZoneDeVague(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const { codeZone, vagueId } = schemaZoneVague.parse(Object.fromEntries(formData));
  await vagueOuverte(vagueId);
  const n = (
    await prisma.zoneProspection.updateMany({ where: { codeZone, vagueId }, data: { vagueId: null, statut: 'A_TRAITER' } })
  ).count;
  await audit({ userId: user.id, action: 'PROSPECTION_ZONE_RETIREE', entity: 'Vague', entityId: vagueId, after: { codeZone, retirees: n } });
  revaliderTout();
}

// ------------------------------------------------------------------ vagues

const schemaVague = z.object({
  nom: z.string().trim().min(1, 'Nom obligatoire.').max(120),
  canal: z.enum(['BOITAGE', 'COURRIER']),
  prevueLe: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
  notes: z.string().trim().max(2000),
});

export async function creerVague(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const p = schemaVague.parse({
    nom: formData.get('nom') ?? '',
    canal: formData.get('canal'),
    prevueLe: formData.get('prevueLe') ?? '',
    notes: formData.get('notes') ?? '',
  });
  const vague = await prisma.vague.create({
    data: {
      nom: p.nom,
      canal: p.canal,
      prevueLe: p.prevueLe ? new Date(`${p.prevueLe}T00:00:00`) : null,
      notes: p.notes || null,
      createdById: user.id,
    },
  });
  await audit({ userId: user.id, action: 'PROSPECTION_VAGUE_CREEE', entity: 'Vague', entityId: vague.id, after: p });
  revaliderTout();
  redirect(`/prospection/vagues/${vague.id}`);
}

const schemaStatutVague = z.object({
  id: z.string().min(1),
  statut: z.enum(['BROUILLON', 'VALIDEE', 'DISTRIBUEE', 'CLOTUREE']),
});

/**
 * Fait avancer une vague. Au passage en DISTRIBUEE, la date est posée sur la
 * vague et sur chacune de ses rues, qui passent en statut DISTRIBUEE, et le
 * nombre d'envois directs (adresses affectées directement, hors adresses
 * d'une rue de la vague) est figé dans `envoisDirects`.
 */
export async function changerStatutVague(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const { id, statut } = schemaStatutVague.parse(Object.fromEntries(formData));
  const vague = await prisma.vague.findUniqueOrThrow({ where: { id }, select: { statut: true } });
  if (!transitionVagueAutorisee(vague.statut, statut)) {
    throw new Error(`Passage de ${vague.statut} à ${statut} non autorisé.`);
  }
  const maintenant = new Date();
  let envoisDirects: number | undefined;
  if (statut === 'DISTRIBUEE') {
    envoisDirects = (await compterDirectes([id])).get(id) ?? 0;
    await prisma.$transaction([
      prisma.vague.update({ where: { id }, data: { statut, distribueeLe: maintenant, envoisDirects } }),
      prisma.zoneProspection.updateMany({ where: { vagueId: id }, data: { statut: 'DISTRIBUEE', distribueeLe: maintenant } }),
    ]);
  } else {
    await prisma.vague.update({ where: { id }, data: { statut } });
  }
  await audit({ userId: user.id, action: 'PROSPECTION_VAGUE_STATUT', entity: 'Vague', entityId: id, before: vague, after: { statut, envoisDirects } });
  revaliderTout();
}

/** Supprime une vague non distribuée ; ses rues redeviennent « à traiter ». */
export async function supprimerVague(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const id = z.string().min(1).parse(formData.get('id'));
  const vague = await vagueOuverte(id);
  const [liberees] = await prisma.$transaction([
    prisma.zoneProspection.updateMany({ where: { vagueId: id }, data: { vagueId: null, statut: 'A_TRAITER' } }),
    prisma.vague.delete({ where: { id } }),
  ]);
  await audit({ userId: user.id, action: 'PROSPECTION_VAGUE_SUPPRIMEE', entity: 'Vague', entityId: id, before: vague, after: { ruesLiberees: liberees.count } });
  revaliderTout();
  redirect('/prospection/vagues');
}

// -------------------------------------------------------------- opposition

const MOTIFS = ['COURRIER', 'TELEPHONE', 'COURRIEL', 'SUR_PLACE', 'AUTRE'] as const;

const schemaOpposition = z.object({
  adresse: z.string().trim().min(5, 'Adresse trop courte.').max(300),
  motif: z.enum(MOTIFS),
});

export interface SuggestionOpposition {
  id: string;
  adresse: string;
}

export interface EtatOpposition {
  erreur?: string;
  /** Adresses importées supprimées par la dernière inscription */
  retirees?: number;
  /** Aide à la saisie : adresses de la base dont l'adresse normalisée contient la saisie */
  suggestions?: SuggestionOpposition[];
  /** Recherche faite sans résultat */
  rechercheVide?: boolean;
}

/**
 * Jusqu'à 10 adresses de la base dont l'adresse normalisée (même règle que
 * normaliserAdresse) CONTIENT la saisie normalisée, dans le même code postal
 * s'il est saisi (filtre indexé par département).
 */
async function suggestionsOpposition(saisie: string): Promise<SuggestionOpposition[]> {
  const { codePostal, motifs } = requeteSuggestionsOpposition(saisie);
  const departement = codePostal ? departementDepuisCodePostal(codePostal) : null;
  for (const motif of motifs) {
    // Motif réduit à [a-z0-9 ] par normaliserAdresse : aucun caractère spécial de LIKE.
    const like = `%${motif}%`;
    const lignes = await prisma.$queryRaw<SuggestionOpposition[]>`
      SELECT id, adresse FROM "AdresseProspection"
       WHERE ${codePostal && departement ? Prisma.sql`departement = ${departement} AND "codePostal" = ${codePostal} AND` : Prisma.empty}
             trim(regexp_replace(
               translate(lower(adresse), 'àáâãäåāçćèéêëēìíîïīñòóôõöōùúûüūýÿœæ', 'aaaaaaacceeeeeiiiiinoooooouuuuuyy  '),
               '[^a-z0-9]+', ' ', 'g')) LIKE ${like}
       ORDER BY adresse
       LIMIT ${MAX_SUGGESTIONS_OPPOSITION}`;
    if (lignes.length) return lignes;
  }
  return [];
}

/**
 * Inscrit une adresse sur la liste d'opposition (RGPD art. 21) : seule son
 * empreinte est conservée, et les adresses importées correspondantes sont
 * supprimées. L'adresse saisie n'est ni stockée ni journalisée. Si aucune
 * adresse importée ne correspond exactement, propose les adresses proches
 * de la base (aide à la saisie), à cocher. Bouton « Chercher » : recherche
 * seule, sans inscription.
 */
export async function enregistrerOpposition(_prev: EtatOpposition, formData: FormData): Promise<EtatOpposition> {
  const user = await utilisateur();
  const parse = schemaOpposition.safeParse({ adresse: formData.get('adresse') ?? '', motif: formData.get('motif') });
  if (!parse.success) return { erreur: parse.error.issues[0]?.message ?? 'Saisie invalide.' };
  if (formData.get('mode') === 'CHERCHER') {
    const suggestions = await suggestionsOpposition(parse.data.adresse);
    return { suggestions, rechercheVide: suggestions.length === 0 };
  }
  const cle = cleAdresse(parse.data.adresse);
  const [, supprimees] = await prisma.$transaction([
    prisma.oppositionAdresse.upsert({
      where: { cle },
      create: { cle, motif: parse.data.motif },
      update: { motif: parse.data.motif },
    }),
    prisma.adresseProspection.deleteMany({ where: { cle } }),
  ]);
  await audit({
    userId: user.id,
    action: 'PROSPECTION_OPPOSITION',
    entity: 'OppositionAdresse',
    entityId: cle,
    after: { motif: parse.data.motif, adressesSupprimees: supprimees.count },
  });
  revaliderTout();
  if (supprimees.count > 0) return { retirees: supprimees.count };
  const suggestions = await suggestionsOpposition(parse.data.adresse);
  return { retirees: 0, suggestions, rechercheVide: suggestions.length === 0 };
}

const schemaOppositionSuggestions = z.object({
  ids: z.array(z.string().min(1).max(40)).min(1, 'Cochez au moins une adresse.').max(MAX_SUGGESTIONS_OPPOSITION),
  motif: z.enum(MOTIFS),
});

/** Inscrit sur la liste d'opposition les adresses cochées parmi les suggestions. */
export async function opposerSuggestions(_prev: EtatOpposition, formData: FormData): Promise<EtatOpposition> {
  const user = await utilisateur();
  const parse = schemaOppositionSuggestions.safeParse({ ids: formData.getAll('ids'), motif: formData.get('motif') });
  if (!parse.success) return { erreur: parse.error.issues[0]?.message ?? 'Saisie invalide.' };
  const adresses = await prisma.adresseProspection.findMany({ where: { id: { in: parse.data.ids } }, select: { cle: true } });
  const cles = [...new Set(adresses.map((a) => a.cle))];
  if (cles.length === 0) return { erreur: 'Adresses introuvables (déjà retirées ?).' };
  const [, supprimees] = await prisma.$transaction([
    prisma.oppositionAdresse.createMany({ data: cles.map((cle) => ({ cle, motif: parse.data.motif })), skipDuplicates: true }),
    prisma.adresseProspection.deleteMany({ where: { cle: { in: cles } } }),
  ]);
  for (const cle of cles) {
    await audit({
      userId: user.id,
      action: 'PROSPECTION_OPPOSITION',
      entity: 'OppositionAdresse',
      entityId: cle,
      after: { motif: parse.data.motif, depuis: 'SUGGESTION' },
    });
  }
  revaliderTout();
  return { retirees: supprimees.count };
}
