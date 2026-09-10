'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { avancerStatut, chargerOpportunite, devisCourant } from '@/lib/server/opportunites';
import { calculerDevis, enregistrerBrouillon, lireConfiguration } from '@/lib/server/devis';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';

/** Récupère la configuration courante, en repartant du brouillon existant. */
async function configurationCourante(opportuniteId: string) {
  const user = await requireUser();
  const opportunite = await chargerOpportunite(opportuniteId, user);
  const { version } = devisCourant(opportunite);
  return { user, opportunite, configuration: lireConfiguration(version?.snapshot ?? null) };
}

export async function choisirProduits(opportuniteId: string, productIds: string[]): Promise<void> {
  const { user, opportunite, configuration } = await configurationCourante(opportuniteId);
  assertCan(user.role, 'quote:create');

  await enregistrerBrouillon(opportunite, { ...configuration, selectedProductIds: productIds });
  await audit({
    userId: user.id,
    action: 'SELECTION_MATERIEL',
    entity: 'Opportunity',
    entityId: opportuniteId,
    after: { productIds },
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}

export async function choisirTarifMonoSplit(opportuniteId: string, priceCode: string): Promise<void> {
  const { user, opportunite, configuration } = await configurationCourante(opportuniteId);
  assertCan(user.role, 'quote:create');
  await enregistrerBrouillon(opportunite, { ...configuration, monoSplitPriceCode: priceCode });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}

export async function basculerOption(opportuniteId: string, code: string): Promise<void> {
  const { user, opportunite, configuration } = await configurationCourante(opportuniteId);
  assertCan(user.role, 'quote:create');

  const selection = new Set(configuration.selectedOptionCodes);
  if (selection.has(code)) selection.delete(code);
  else selection.add(code);

  await enregistrerBrouillon(opportunite, {
    ...configuration,
    selectedOptionCodes: [...selection],
  });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
}

const paiementSchema = z.object({
  paymentMethod: z.enum(['VIREMENT', 'CHEQUE', 'ESPECES']).nullable(),
  paymentNote: z.string().trim().max(500).nullable(),
});

export async function enregistrerPaiement(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const { user, opportunite, configuration } = await configurationCourante(opportuniteId);
  assertCan(user.role, 'quote:create');

  const parsed = paiementSchema.safeParse({
    paymentMethod: (formData.get('paymentMethod') as string) || null,
    paymentNote: (formData.get('paymentNote') as string)?.trim() || null,
  });
  if (!parsed.success) return { erreur: 'Mode de règlement invalide.' };

  await enregistrerBrouillon(opportunite, { ...configuration, ...parsed.data });
  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: 'Mode de règlement enregistré.' };
}

/** Émet le devis : la version est figée et le statut passe à DEVIS GÉNÉRÉ. */
export async function genererDevis(opportuniteId: string): Promise<void> {
  const user = await requireUser();
  assertCan(user.role, 'quote:create');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  const { quote, version } = devisCourant(opportunite);
  if (!quote || !version) return;

  const configuration = lireConfiguration(version.snapshot);
  const calcul = await calculerDevis(opportunite, configuration);

  // Le devis n'est pas émis si un contrôle bloquant subsiste.
  if (!calcul.checks.canSign) return;

  await prisma.$transaction([
    prisma.quote.update({ where: { id: quote.id }, data: { status: 'GENERE' } }),
    prisma.quoteVersion.update({
      where: { id: version.id },
      data: { issuedAt: new Date(), createdById: user.id },
    }),
  ]);

  await avancerStatut(opportuniteId, 'DEVIS_GENERE', user.id);
  await audit({
    userId: user.id,
    action: 'DEVIS_GENERE',
    entity: 'QuoteVersion',
    entityId: version.id,
    after: { number: quote.number, remainingCostCents: version.remainingCostCents },
  });

  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  redirect(`/opportunites/${opportuniteId}/devis`);
}
