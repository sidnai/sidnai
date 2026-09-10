'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { chargerOpportunite } from '@/lib/server/opportunites';
import {
  calculerAirAir,
  calculerAirEau,
  persisterAirAir,
  persisterAirEau,
} from '@/lib/server/dimensionnement';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';

const parametresSchema = z.object({
  indoorSetpointC: z.coerce.number().int().min(10).max(30),
  baseTempOverrideC: z.union([z.coerce.number().min(-30).max(20), z.literal('').transform(() => null)]).nullable(),
  /** Coefficient G en W/(m³·K), saisi directement le cas échéant. */
  coefficientG: z.union([z.coerce.number().min(0.1).max(10), z.literal('').transform(() => null)]).nullable(),
});

export async function lancerDimensionnement(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  if (!opportunite.systemType) return { erreur: "Choisissez d'abord Air/Eau ou Air/Air." };

  const parsed = parametresSchema.safeParse({
    indoorSetpointC: formData.get('indoorSetpointC'),
    baseTempOverrideC: String(formData.get('baseTempOverrideC') ?? '').replace(',', '.'),
    coefficientG: String(formData.get('coefficientG') ?? '').replace(',', '.'),
  });
  if (!parsed.success) {
    return { erreur: parsed.error.issues[0]?.message ?? 'Vérifiez les paramètres de calcul.' };
  }

  const parametres = {
    indoorSetpointC: parsed.data.indoorSetpointC,
    baseTempOverrideDeciC:
      parsed.data.baseTempOverrideC === null ? null : Math.round(parsed.data.baseTempOverrideC * 10),
    coefficientOverrideMilli:
      parsed.data.coefficientG === null ? null : Math.round(parsed.data.coefficientG * 1000),
  };

  const sizingId =
    opportunite.systemType === 'AIR_EAU'
      ? await persisterAirEau(opportuniteId, await calculerAirEau(opportunite, parametres))
      : await persisterAirAir(opportuniteId, await calculerAirAir(opportunite, parametres));

  await audit({
    userId: user.id,
    action: 'DIMENSIONNEMENT',
    entity: 'SizingCalculation',
    entityId: sizingId,
    after: { systemType: opportunite.systemType, ...parametres },
  });

  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: 'Dimensionnement effectué.' };
}

const pieceSchema = z.object({
  name: z.string().trim().min(1, 'Nom de la pièce obligatoire.').max(60),
  areaM2: z.coerce.number().min(1, 'Surface invalide.').max(500),
  ceilingHeightCm: z.coerce.number().int().min(150).max(600),
});

export async function ajouterPiece(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  if (!opportunite.visit) return { erreur: 'Visite introuvable.' };

  const parsed = pieceSchema.safeParse({
    name: formData.get('name'),
    areaM2: String(formData.get('areaM2') ?? '').replace(',', '.'),
    ceilingHeightCm: formData.get('ceilingHeightCm') || opportunite.property.ceilingHeightCm || 250,
  });
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Saisie invalide.' };

  const position = opportunite.visit.rooms.length;
  await prisma.room.create({
    data: {
      visitId: opportunite.visit.id,
      name: parsed.data.name,
      // Surface stockée en m² × 100 pour conserver les décimales.
      areaCm2Scaled: Math.round(parsed.data.areaM2 * 100),
      ceilingHeightCm: parsed.data.ceilingHeightCm,
      position,
    },
  });

  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: 'Pièce ajoutée.' };
}

export async function supprimerPiece(opportuniteId: string, roomId: string): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  const room = opportunite.visit?.rooms.find((r) => r.id === roomId);
  if (!room) return;

  await prisma.room.delete({ where: { id: roomId } });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}

/** Le commercial peut imposer une unité intérieure différente de la proposition. */
export async function choisirUnitePiece(
  opportuniteId: string,
  roomId: string,
  productId: string | null,
): Promise<void> {
  const user = await getSessionUser();
  if (!user) redirect('/connexion');
  assertCan(user.role, 'opportunity:write');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  if (!opportunite.visit?.rooms.some((r) => r.id === roomId)) return;

  await prisma.room.update({ where: { id: roomId }, data: { selectedProductId: productId } });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}
