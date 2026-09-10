/**
 * Envoi de documents au client.
 *
 * Couche d'intégration volontairement REMPLAÇABLE : le CRM ne dépend d'aucun
 * prestataire particulier. Le pilote est choisi par `MAIL_DRIVER`.
 *
 *  - `smtp`  : envoi réel via un serveur SMTP (configuration ci-dessous).
 *  - `journal` (défaut) : aucun envoi réseau. L'envoi est tracé dans le journal
 *    d'audit et l'interface indique clairement que la messagerie n'est pas
 *    configurée. Aucun message n'est jamais présenté comme envoyé s'il ne
 *    l'a pas été.
 */

import 'server-only';
import { audit } from './audit';

export type ResultatEnvoi =
  | { statut: 'ENVOYE'; detail: string }
  | { statut: 'NON_CONFIGURE'; detail: string }
  | { statut: 'ECHEC'; detail: string };

export interface PieceJointe {
  nomFichier: string;
  contenu: Buffer;
  typeMime: string;
}

export interface MessageClient {
  destinataire: string;
  sujet: string;
  corps: string;
  piecesJointes?: PieceJointe[];
}

function configurationSmtp() {
  const host = process.env.SMTP_HOST;
  const from = process.env.MAIL_FROM;
  if (!host || !from) return null;
  return {
    host,
    port: Number.parseInt(process.env.SMTP_PORT ?? '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASSWORD,
    from,
  };
}

export function messagerieConfiguree(): boolean {
  return (process.env.MAIL_DRIVER ?? 'journal') === 'smtp' && configurationSmtp() !== null;
}

export async function envoyerAuClient(
  message: MessageClient,
  contexte: { userId: string; entity: string; entityId: string },
): Promise<ResultatEnvoi> {
  const driver = process.env.MAIL_DRIVER ?? 'journal';
  const config = configurationSmtp();

  if (driver !== 'smtp' || !config) {
    await audit({
      userId: contexte.userId,
      action: 'ENVOI_CLIENT_NON_CONFIGURE',
      entity: contexte.entity,
      entityId: contexte.entityId,
      after: { destinataire: message.destinataire, sujet: message.sujet },
    });
    return {
      statut: 'NON_CONFIGURE',
      detail:
        "La messagerie n'est pas configurée : aucun message n'a été envoyé. Transmettez le document au client depuis le lien PDF, ou renseignez SMTP_HOST et MAIL_FROM.",
    };
  }

  try {
    const { createTransport } = await import('nodemailer');
    const transport = createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    });

    await transport.sendMail({
      from: config.from,
      to: message.destinataire,
      subject: message.sujet,
      text: message.corps,
      attachments: message.piecesJointes?.map((piece) => ({
        filename: piece.nomFichier,
        content: piece.contenu,
        contentType: piece.typeMime,
      })),
    });

    await audit({
      userId: contexte.userId,
      action: 'ENVOI_CLIENT',
      entity: contexte.entity,
      entityId: contexte.entityId,
      after: { destinataire: message.destinataire, sujet: message.sujet },
    });

    return { statut: 'ENVOYE', detail: `Message envoyé à ${message.destinataire}.` };
  } catch (erreur) {
    const detail = erreur instanceof Error ? erreur.message : 'Erreur inconnue';
    await audit({
      userId: contexte.userId,
      action: 'ENVOI_CLIENT_ECHEC',
      entity: contexte.entity,
      entityId: contexte.entityId,
      after: { destinataire: message.destinataire, erreur: detail },
    });
    return { statut: 'ECHEC', detail };
  }
}

/** Corps du message accompagnant un devis signé. */
export function corpsDevisSigne(params: {
  civilite: string;
  nom: string;
  numeroDevis: string;
  entreprise: string;
}): string {
  return [
    `${params.civilite} ${params.nom},`,
    '',
    `Vous trouverez ci-joint votre devis ${params.numeroDevis}, signé ce jour.`,
    '',
    'Notre service administratif reprend contact avec vous pour la constitution du dossier.',
    '',
    "Les montants d'aides figurant sur ce devis sont estimatifs, sous réserve d'éligibilité,",
    'de validation des dossiers et des barèmes en vigueur.',
    '',
    'Cordialement,',
    params.entreprise,
  ].join('\n');
}
