'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth/session';
import { assertCan } from '@/lib/auth/rbac';
import { audit } from '@/lib/server/audit';
import { avancerStatut, chargerOpportunite, devisCourant } from '@/lib/server/opportunites';
import { calculerDevis, lireConfiguration } from '@/lib/server/devis';
import { rendreDevisPdf } from '@/lib/pdf/rendu';
import { storeFile } from '@/lib/server/storage';
import { getCrmSettings } from '@/lib/server/settings';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';

const signatureSchema = z.object({
  signerName: z.string().trim().min(2, 'Le nom du signataire est obligatoire.').max(120),
  signerEmail: z.union([z.string().trim().email('Adresse e-mail invalide.'), z.literal('')]),
  /** Image PNG de la signature manuscrite, en data URL. */
  signatureImage: z.string().trim().min(1, 'La signature est obligatoire.'),
  consentement: z.literal('true', { message: "Le client doit confirmer son accord (« Bon pour accord »)." }),
});

/**
 * Signature électronique du devis.
 *
 * Après signature :
 *  1. horodatage ;
 *  2. version immuable du devis signé (verrouillage + empreinte SHA-256) ;
 *  3. génération du PDF définitif, conservé chiffré ;
 *  4. passage au statut SIGNÉ ;
 *  5. ouverture de la phase DOSSIER ADMINISTRATIF et création des tâches.
 *
 * La signature ne modifie JAMAIS silencieusement le devis : les contrôles
 * sont rejoués juste avant, et un blocage interrompt l'opération.
 */
export async function signerDevis(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'quote:sign');

  const parsed = signatureSchema.safeParse({
    signerName: formData.get('signerName') ?? '',
    signerEmail: formData.get('signerEmail') ?? '',
    signatureImage: formData.get('signatureImage') ?? '',
    consentement: formData.get('consentement') ?? '',
  });
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Signature invalide.' };

  // Une configuration incomplète ne doit jamais être découverte au moment de
  // faire signer : on le dit clairement plutôt que de laisser échouer l'écran.
  const { blocagesConfiguration } = await import('@/lib/server/configuration');
  const blocages = blocagesConfiguration();
  if (blocages.length > 0) {
    return {
      erreur: `Signature impossible, configuration incomplète : ${blocages.map((b) => b.detail).join(' ')}`,
    };
  }

  const opportunite = await chargerOpportunite(opportuniteId, user);
  const { quote, version } = devisCourant(opportunite);
  if (!quote || !version) return { erreur: "Aucun devis à signer." };
  if (version.locked) return { erreur: 'Ce devis est déjà signé.' };

  // Les contrôles sont rejoués à l'instant de la signature : un devis expiré
  // entre l'édition et la signature doit être bloqué.
  const configuration = lireConfiguration(version.snapshot);
  const calcul = await calculerDevis(opportunite, configuration, version.issuedAt);
  if (!calcul.checks.canSign) {
    const bloquants = calcul.checks.checks.filter((c) => c.status === 'BLOQUANT');
    return {
      erreur: `Signature impossible : ${bloquants.map((c) => c.detail).join(' ')}`,
    };
  }

  // Décodage de l'image de signature (data URL PNG).
  const dataUrl = parsed.data.signatureImage;
  const base64 = dataUrl.startsWith('data:image/png;base64,') ? dataUrl.slice(22) : null;
  if (!base64) return { erreur: 'Format de signature non reconnu.' };
  const signatureBuffer = Buffer.from(base64, 'base64');
  if (signatureBuffer.byteLength > 2 * 1024 * 1024) return { erreur: 'Signature trop volumineuse.' };

  let signatureStockee: Awaited<ReturnType<typeof storeFile>>;
  try {
    signatureStockee = await storeFile(signatureBuffer, { prefix: 'signatures' });
  } catch (erreur) {
    return {
      erreur: `Impossible d'enregistrer la signature : ${erreur instanceof Error ? erreur.message : 'erreur de stockage'}. Aucun devis n'a été signé.`,
    };
  }

  // PDF définitif, rendu depuis le snapshot figé.
  let rendu: Awaited<ReturnType<typeof rendreDevisPdf>>;
  try {
    rendu = await rendreDevisPdf({
    version: { ...version, lines: version.lines },
    numero: quote.number,
    client: opportunite.customer,
    chantier: {
      addressLine1: opportunite.property.addressLine1,
      postalCode: opportunite.property.postalCode,
      city: opportunite.property.city,
      pdl: opportunite.property.electrical?.pdlPrm ?? null,
      },
    });
  } catch (erreur) {
    return {
      erreur: `Impossible de générer le PDF définitif : ${erreur instanceof Error ? erreur.message : 'erreur inconnue'}. Aucun devis n'a été signé.`,
    };
  }
  const { buffer, hash } = rendu;
  const pdfStocke = await storeFile(buffer, { prefix: 'devis' });

  const headerList = await headers();
  const ipAddress = headerList.get('x-forwarded-for');
  const userAgent = headerList.get('user-agent');
  const signedAt = new Date();
  const settings = await getCrmSettings();

  await prisma.$transaction([
    // Verrouillage définitif de la version signée.
    prisma.quoteVersion.update({
      where: { id: version.id },
      data: {
        locked: true,
        frozenAt: signedAt,
        pdfStorageKey: pdfStocke.storageKey,
        pdfHash: hash,
        checks: calcul.checks as never,
      },
    }),
    prisma.quote.update({ where: { id: quote.id }, data: { status: 'SIGNE' } }),
    prisma.signature.create({
      data: {
        versionId: version.id,
        signerName: parsed.data.signerName,
        signerEmail: parsed.data.signerEmail || null,
        signatureImageKey: signatureStockee.storageKey,
        signedAt,
        ipAddress,
        userAgent,
        documentHash: hash,
        provider: 'INTERNE',
        evidence: {
          methode: 'Signature manuscrite capturée dans le CRM',
          horodatage: signedAt.toISOString(),
          signataire: parsed.data.signerName,
          commercial: `${user.firstName} ${user.lastName} (${user.email})`,
          empreinteDocument: hash,
          empreinteSignature: signatureStockee.contentHash,
          numeroDevis: quote.number,
          version: version.versionNumber,
          resteAChargeCents: version.remainingCostCents,
          ipAddress,
          userAgent,
          consentement: "Mention « Bon pour accord » confirmée par le client.",
        },
      },
    }),
    // Ouverture de la phase administrative : tâches back-office et technique.
    prisma.task.createMany({
      data: [
        {
          opportunityId: opportuniteId,
          type: 'COLLECTE_DOCUMENTS',
          title: 'Collecter les pièces administratives du client',
          assigneeRole: 'ADMINISTRATIF',
          status: 'A_FAIRE',
        },
        {
          opportunityId: opportuniteId,
          type: 'BACK_OFFICE_AIDES',
          title: "Créer et traiter les dossiers d'aides (MaPrimeRénov' et CEE)",
          description:
            "Hors responsabilité du commercial terrain. Les montants du devis sont estimatifs jusqu'à validation.",
          assigneeRole: 'ADMINISTRATIF',
          status: 'A_FAIRE',
        },
        {
          opportunityId: opportuniteId,
          type: 'VALIDATION_TECHNIQUE',
          title: "Vérifier le dimensionnement, l'implantation et les contraintes avant installation",
          assigneeRole: 'TECHNIQUE',
          status: 'A_FAIRE',
        },
        {
          opportunityId: opportuniteId,
          type: 'PLANIFICATION_INSTALLATION',
          title: `Planifier l'installation (projection J+${settings.installLeadDaysMin} à J+${settings.installLeadDaysMax}, sous réserve)`,
          assigneeRole: 'ADMINISTRATIF',
          status: 'A_FAIRE',
        },
      ],
    }),
    prisma.installation.upsert({
      where: { opportunityId: opportuniteId },
      create: { opportunityId: opportuniteId },
      update: {},
    }),
  ]);

  await avancerStatut(opportuniteId, 'SIGNE', user.id);
  await avancerStatut(opportuniteId, 'DOSSIER_ADMINISTRATIF', user.id);

  await audit({
    userId: user.id,
    action: 'SIGNATURE_DEVIS',
    entity: 'QuoteVersion',
    entityId: version.id,
    after: { numero: quote.number, signataire: parsed.data.signerName, empreinte: hash },
    ipAddress,
  });

  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: 'Devis signé.' };
}

/** Date d'installation PRÉVISIONNELLE proposée par le commercial. */
export async function proposerDateInstallation(
  opportuniteId: string,
  _prev: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'opportunity:write');
  await chargerOpportunite(opportuniteId, user);

  const valeur = String(formData.get('provisionalInstallDate') ?? '').trim();
  if (!valeur) return { erreur: 'Choisissez une date.' };
  const date = new Date(`${valeur}T09:00:00`);
  if (Number.isNaN(date.getTime())) return { erreur: 'Date invalide.' };

  await prisma.$transaction([
    prisma.opportunity.update({
      where: { id: opportuniteId },
      data: {
        provisionalInstallDate: date,
        provisionalDateNote:
          "Date prévisionnelle, sous réserve du traitement administratif du dossier et de la validation technique.",
      },
    }),
    prisma.installation.upsert({
      where: { opportunityId: opportuniteId },
      create: { opportunityId: opportuniteId, provisionalDate: date },
      update: { provisionalDate: date },
    }),
  ]);

  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');
  return { succes: 'Date prévisionnelle enregistrée.' };
}

/**
 * Envoi du devis signé au client.
 * Le PDF transmis est l'exemplaire FIGÉ conservé au moment de la signature,
 * jamais un nouveau rendu.
 */
export async function envoyerDevisSigne(
  opportuniteId: string,
  _prev: EtatFormulaire,
  _formData: FormData,
): Promise<EtatFormulaire> {
  const user = await requireUser();
  assertCan(user.role, 'quote:sign');

  const opportunite = await chargerOpportunite(opportuniteId, user);
  const { quote, version } = devisCourant(opportunite);
  if (!quote || !version?.signature) return { erreur: "Aucun devis signé à envoyer." };

  const destinataire = version.signature.signerEmail ?? opportunite.customer.email;
  if (!destinataire) {
    return { erreur: "Aucune adresse e-mail connue pour ce client. Renseignez-la sur la fiche client." };
  }
  if (!version.pdfStorageKey) return { erreur: 'Le PDF signé est introuvable.' };

  const { readStoredFile } = await import('@/lib/server/storage');
  const { corpsDevisSigne, envoyerAuClient } = await import('@/lib/server/envoi');
  const settings = await getCrmSettings();
  const contenu = await readStoredFile(version.pdfStorageKey);

  const civilites: Record<string, string> = { M: 'Monsieur', MME: 'Madame', M_ET_MME: 'Madame, Monsieur' };

  const resultat = await envoyerAuClient(
    {
      destinataire,
      sujet: `Votre devis ${quote.number} — ${settings.company.name ?? 'Rapide Chauffage'}`,
      corps: corpsDevisSigne({
        civilite: civilites[opportunite.customer.civility] ?? '',
        nom: `${opportunite.customer.firstName} ${opportunite.customer.lastName}`,
        numeroDevis: quote.number,
        entreprise: settings.company.name ?? 'Rapide Chauffage',
      }),
      piecesJointes: [
        {
          nomFichier: `Devis-${quote.number}-signe.pdf`,
          contenu,
          typeMime: 'application/pdf',
        },
      ],
    },
    { userId: user.id, entity: 'QuoteVersion', entityId: version.id },
  );

  revalidatePath(`/opportunites/${opportuniteId}`, 'layout');

  if (resultat.statut === 'ENVOYE') return { succes: resultat.detail };
  // On n'annonce jamais un envoi qui n'a pas eu lieu.
  return { erreur: resultat.detail };
}
