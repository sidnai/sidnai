'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan, opportunityScope } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { getCrmSettings } from '@/lib/server/settings';
import {
  STATUTS_OPPORTUNITE_SIGNES,
  TYPES_PARTENAIRE,
  champsRenseignes,
  genererCodePartenaire,
  journalModificationPartenaire,
  nomParrain,
} from '@/lib/prospection/partenaires';

async function utilisateur() {
  const user = await requireUser();
  assertCan(user.role, 'prospect:manage');
  return user;
}

function avecMessage(chemin: string, message: string): string {
  return `${chemin}?message=${encodeURIComponent(message)}`;
}

/** Tire un code libre en base (quelques essais suffisent largement). */
async function codeLibre(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const code = genererCodePartenaire();
    const pris = await prisma.partenaire.findUnique({ where: { code }, select: { id: true } });
    if (!pris) return code;
  }
  throw new Error('Impossible de générer un code partenaire unique.');
}

const texte = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Texte trop long (${max} caractères max).`)
    .transform((v) => v || null);

const champsCommuns = {
  nom: z.string().trim().min(1, 'Indiquez le nom du partenaire.').max(120, 'Nom trop long.'),
  contactNom: texte(120),
  telephone: texte(30),
  email: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === '' || z.email().safeParse(v).success, 'E-mail invalide.')
    .transform((v) => v || null),
  adresse: texte(300),
  conventionSigneeLe: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Date de convention invalide.')
    .transform((v) => (v ? new Date(`${v}T12:00:00Z`) : null)),
  conditions: texte(4000),
  notes: texte(4000),
};

const schemaCreation = z.object({
  ...champsCommuns,
  // Le parrainage se crée à partir d'un client signé (creerParrainage).
  type: z.enum(TYPES_PARTENAIRE.filter((t) => t !== 'CLIENT_PARRAIN') as [string, ...string[]], {
    message: 'Type de partenaire invalide.',
  }),
});

const schemaModification = z.object({ id: z.string().min(1), ...champsCommuns });

function lire(formData: FormData, cles: string[]): Record<string, string> {
  const r: Record<string, string> = {};
  for (const c of cles) {
    const v = formData.get(c);
    r[c] = typeof v === 'string' ? v : '';
  }
  return r;
}

const CLES = ['nom', 'contactNom', 'telephone', 'email', 'adresse', 'conventionSigneeLe', 'conditions', 'notes'];

export async function creerPartenaire(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const parse = schemaCreation.safeParse(lire(formData, [...CLES, 'type']));
  if (!parse.success) redirect(avecMessage('/partenaires/nouveau', parse.error.issues[0]?.message ?? 'Saisie invalide.'));
  const d = parse.data;
  const code = await codeLibre();
  const partenaire = await prisma.partenaire.create({
    data: { ...d, type: d.type as (typeof TYPES_PARTENAIRE)[number], code },
  });
  await audit({
    userId: user.id,
    action: 'PARTENAIRE_CREATION',
    entity: 'Partenaire',
    entityId: partenaire.id,
    // Coordonnées : seule la liste des champs renseignés est journalisée, jamais leurs valeurs.
    after: { code, nom: d.nom, type: d.type, conventionSigneeLe: d.conventionSigneeLe, conditions: d.conditions, ...champsRenseignes(d) },
  });
  revalidatePath('/partenaires');
  redirect(avecMessage(`/partenaires/${partenaire.id}`, `Partenaire créé, code ${code}.`));
}

export async function modifierPartenaire(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const id = String(formData.get('id') ?? '');
  const parse = schemaModification.safeParse({ id, ...lire(formData, CLES) });
  if (!parse.success) redirect(avecMessage(`/partenaires/${id}`, parse.error.issues[0]?.message ?? 'Saisie invalide.'));
  const { id: _id, ...d } = parse.data;
  const avant = await prisma.partenaire.findUnique({ where: { id } });
  if (!avant) redirect(avecMessage('/partenaires', 'Partenaire introuvable.'));
  await prisma.partenaire.update({ where: { id }, data: d });
  await audit({
    userId: user.id,
    action: 'PARTENAIRE_MODIFICATION',
    entity: 'Partenaire',
    entityId: id,
    // Coordonnées (téléphone, e-mail, contact, adresse) et notes : liste des champs modifiés, sans valeurs.
    ...journalModificationPartenaire(avant, d),
  });
  revalidatePath('/partenaires');
  revalidatePath(`/partenaires/${id}`);
  redirect(avecMessage(`/partenaires/${id}`, 'Modifications enregistrées.'));
}

export async function basculerActivationPartenaire(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const id = String(formData.get('id') ?? '');
  const avant = await prisma.partenaire.findUnique({ where: { id }, select: { actif: true } });
  if (!avant) redirect(avecMessage('/partenaires', 'Partenaire introuvable.'));
  const actif = !avant.actif;
  await prisma.partenaire.update({ where: { id }, data: { actif } });
  await audit({
    userId: user.id,
    action: actif ? 'PARTENAIRE_ACTIVATION' : 'PARTENAIRE_DESACTIVATION',
    entity: 'Partenaire',
    entityId: id,
    before: { actif: avant.actif },
    after: { actif },
  });
  revalidatePath('/partenaires');
  revalidatePath(`/partenaires/${id}`);
  redirect(
    avecMessage(
      `/partenaires/${id}`,
      actif ? 'Partenaire réactivé : son lien fonctionne de nouveau.' : 'Partenaire désactivé : son lien ne rattache plus de demande.',
    ),
  );
}

/** Code de parrainage pour un client ayant au moins un dossier signé. */
export async function creerParrainage(formData: FormData): Promise<void> {
  const user = await utilisateur();
  const customerId = String(formData.get('customerId') ?? '');
  const settings = await getCrmSettings();
  const client = await prisma.customer.findFirst({
    where: {
      id: customerId,
      archivedAt: null,
      opportunities: {
        some: {
          status: { in: [...STATUTS_OPPORTUNITE_SIGNES] },
          ...opportunityScope(user.role, user.id, settings.enforceOwnerScope),
        },
      },
    },
    select: { id: true },
  });
  if (!client) redirect(avecMessage('/partenaires/nouveau', 'Client introuvable ou sans dossier signé.'));

  const existant = await prisma.partenaire.findFirst({
    where: { customerId: client.id, type: 'CLIENT_PARRAIN' },
    select: { id: true },
  });
  if (existant) redirect(avecMessage(`/partenaires/${existant.id}`, 'Ce client a déjà un code de parrainage.'));

  const code = await codeLibre();
  let id: string;
  try {
    const p = await prisma.partenaire.create({
      data: {
        code,
        // Nom neutre : le nom du client ne doit pas apparaître hors de son périmètre
        // (liste des partenaires, tableau de bord, kit).
        nom: nomParrain(code),
        type: 'CLIENT_PARRAIN',
        customerId: client.id,
      },
    });
    id = p.id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      redirect(avecMessage('/partenaires/nouveau', 'Code déjà pris, réessayez.'));
    }
    throw e;
  }
  await audit({
    userId: user.id,
    action: 'PARRAINAGE_CREATION',
    entity: 'Partenaire',
    entityId: id,
    after: { code, customerId: client.id, type: 'CLIENT_PARRAIN' },
  });
  revalidatePath('/partenaires');
  redirect(avecMessage(`/partenaires/${id}`, `Code de parrainage créé : ${code}.`));
}
