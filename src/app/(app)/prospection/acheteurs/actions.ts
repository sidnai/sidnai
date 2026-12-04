'use server';

/**
 * Actions du canal 2 (acheteurs récents) : affectation directe d'adresses
 * ACHAT_DVF à une vague de courrier adressé. Chaque action est journalisée.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { vagueModifiable } from '@/lib/prospection/crm';
import { lireFiltresAcheteurs, rueSansVague, sansVague, whereAcheteurs } from './filtres';

const STATUTS_OUVERTS = ['BROUILLON', 'VALIDEE'] as const;
const MAX_PREMIERES = 5000;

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

/** Vague de courrier adressé encore modifiable (brouillon ou validée). */
async function vagueCourrier(vagueId: string, retour: string) {
  const vague = await prisma.vague.findUnique({ where: { id: vagueId }, select: { id: true, nom: true, canal: true, statut: true } });
  if (!vague) redirect(avecMessage(retour, 'Vague introuvable.'));
  if (vague.canal !== 'COURRIER') redirect(avecMessage(retour, 'Seule une vague « courrier adressé » peut recevoir des adresses.'));
  if (!vagueModifiable(vague.statut)) redirect(avecMessage(retour, 'Cette vague est déjà distribuée : elle n’est plus modifiable.'));
  return vague;
}

/**
 * Une adresse déjà dans une vague distribuée ou clôturée n'est jamais
 * déplacée, et une adresse dont la rue est déjà dans une vague n'est jamais
 * affectée directement (elle recevrait deux courriers).
 */
const deplacable = {
  AND: [{ OR: [{ vagueId: null }, { vague: { statut: { in: [...STATUTS_OUVERTS] } } }] }, rueSansVague],
};

const schemaGroupe = z.object({
  operation: z.enum(['AFFECTER', 'RETIRER']),
  vagueId: z.string().optional(),
  ids: z.array(z.string().min(1).max(40)).min(1, 'Aucune adresse cochée.').max(500),
});

/** Action groupée sur les adresses cochées. */
export async function actionGroupeeAcheteurs(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const retour = retourSur(formData.get('retour'), '/prospection/acheteurs');
  const parse = schemaGroupe.safeParse({
    operation: formData.get('operation'),
    vagueId: formData.get('vagueId') || undefined,
    ids: formData.getAll('ids'),
  });
  if (!parse.success) redirect(avecMessage(retour, parse.error.issues[0]?.message ?? 'Saisie invalide.'));
  const { operation, vagueId, ids } = parse.data;

  let n = 0;
  if (operation === 'AFFECTER') {
    if (!vagueId) redirect(avecMessage(retour, 'Choisissez une vague.'));
    const vague = await vagueCourrier(vagueId, retour);
    n = (
      await prisma.adresseProspection.updateMany({
        where: { id: { in: ids }, source: 'ACHAT_DVF', ...deplacable },
        data: { vagueId: vague.id },
      })
    ).count;
    await audit({ userId: user.id, action: 'PROSPECTION_ACHETEURS_VAGUE', entity: 'Vague', entityId: vague.id, after: { ids, affectees: n } });
    revalidatePath('/prospection', 'layout');
    const ecartees = ids.length - n;
    redirect(
      avecMessage(
        retour,
        `${n.toLocaleString('fr-FR')} adresse(s) affectée(s) à « ${vague.nom} ».` +
          (ecartees > 0 ? ` ${ecartees.toLocaleString('fr-FR')} écartée(s) : rue déjà dans une vague, ou vague distribuée.` : ''),
      ),
    );
  }
  n = (
    await prisma.adresseProspection.updateMany({
      where: { id: { in: ids }, source: 'ACHAT_DVF', vague: { statut: { in: [...STATUTS_OUVERTS] } } },
      data: { vagueId: null },
    })
  ).count;
  await audit({ userId: user.id, action: 'PROSPECTION_ACHETEURS_RETIRES', entity: 'AdresseProspection', after: { ids, retirees: n } });
  revalidatePath('/prospection', 'layout');
  redirect(avecMessage(retour, `${n.toLocaleString('fr-FR')} adresse(s) retirée(s) de leur vague.`));
}

const schemaPremieres = z.object({
  vagueId: z.string().min(1, 'Choisissez une vague.'),
  nombre: z.coerce.number().int().min(1).max(MAX_PREMIERES),
});

/** Affecte à la vague les N premières adresses libres du filtre courant, par score décroissant. */
export async function ajouterPremieresAcheteurs(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const retour = retourSur(formData.get('retour'), '/prospection/acheteurs');
  const parse = schemaPremieres.safeParse({ vagueId: formData.get('vagueId'), nombre: formData.get('nombre') });
  if (!parse.success) redirect(avecMessage(retour, parse.error.issues[0]?.message ?? 'Saisie invalide.'));
  const vague = await vagueCourrier(parse.data.vagueId, retour);
  const filtres = lireFiltresAcheteurs({
    departement: String(formData.get('departement') ?? ''),
    mois: String(formData.get('mois') ?? ''),
    etiquette: String(formData.get('etiquette') ?? ''),
    energie: String(formData.get('energie') ?? ''),
    scoreMin: String(formData.get('scoreMin') ?? ''),
  });
  const adresses = await prisma.adresseProspection.findMany({
    where: { AND: [whereAcheteurs(filtres), sansVague] },
    orderBy: [{ score: 'desc' }, { dateAchat: 'desc' }, { id: 'asc' }],
    take: parse.data.nombre,
    select: { id: true },
  });
  const ids = adresses.map((a) => a.id);
  const n = (await prisma.adresseProspection.updateMany({ where: { id: { in: ids }, ...sansVague }, data: { vagueId: vague.id } })).count;
  await audit({
    userId: user.id,
    action: 'PROSPECTION_ACHETEURS_VAGUE',
    entity: 'Vague',
    entityId: vague.id,
    after: { filtres, nombre: parse.data.nombre, affectees: n },
  });
  revalidatePath('/prospection', 'layout');
  redirect(avecMessage(retour, `${n.toLocaleString('fr-FR')} adresse(s) affectée(s) à « ${vague.nom} ».`));
}

const schemaRetrait = z.object({ vagueId: z.string().min(1), id: z.string().max(40).optional() });

/**
 * Depuis la fiche d'une vague : retire une adresse affectée directement
 * (champ `id`) ou, sans `id`, toutes les adresses affectées directement.
 */
export async function retirerAcheteursDeVague(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const { vagueId, id } = schemaRetrait.parse({ vagueId: formData.get('vagueId'), id: formData.get('id') || undefined });
  const vague = await prisma.vague.findUniqueOrThrow({ where: { id: vagueId }, select: { statut: true } });
  if (!vagueModifiable(vague.statut)) throw new Error('Cette vague est déjà distribuée : elle n’est plus modifiable.');
  const n = (await prisma.adresseProspection.updateMany({ where: { vagueId, ...(id ? { id } : {}) }, data: { vagueId: null } })).count;
  await audit({
    userId: user.id,
    action: 'PROSPECTION_ACHETEURS_RETIRES',
    entity: 'Vague',
    entityId: vagueId,
    after: { id: id ?? 'TOUTES', retirees: n },
  });
  revalidatePath('/prospection', 'layout');
}
