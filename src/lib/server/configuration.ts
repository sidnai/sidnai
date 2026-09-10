/**
 * Contrôle de configuration.
 *
 * Une clé de chiffrement absente ou mal formée ne doit JAMAIS être découverte
 * au moment où le commercial fait signer un client. Ces vérifications sont
 * exposées dans la console d'administration et rejouées avant toute opération
 * qui écrit un fichier.
 */

import 'server-only';

export interface PointConfiguration {
  cle: string;
  libelle: string;
  ok: boolean;
  detail: string;
  /** true = empêche une fonctionnalité essentielle (signature, documents). */
  critique: boolean;
}

function cleChiffrementValide(): { ok: boolean; detail: string } {
  const brut = process.env.FILE_ENCRYPTION_KEY;
  if (!brut) {
    return { ok: false, detail: 'FILE_ENCRYPTION_KEY absent : aucun document ni signature ne peut être stocké.' };
  }
  let longueur = 0;
  try {
    longueur = Buffer.from(brut, 'base64').length;
  } catch {
    return { ok: false, detail: 'FILE_ENCRYPTION_KEY illisible : encodage base64 attendu.' };
  }
  if (longueur !== 32) {
    return {
      ok: false,
      detail: `FILE_ENCRYPTION_KEY fait ${longueur} octets au lieu de 32. Générer avec : openssl rand -base64 32`,
    };
  }
  return { ok: true, detail: 'Clé AES-256 valide.' };
}

export function verifierConfiguration(): PointConfiguration[] {
  const secret = process.env.AUTH_SECRET ?? '';
  const chiffrement = cleChiffrementValide();

  return [
    {
      cle: 'AUTH_SECRET',
      libelle: 'Secret de session',
      ok: secret.length >= 32,
      detail:
        secret.length >= 32
          ? 'Secret présent.'
          : 'AUTH_SECRET absent ou trop court (48 octets recommandés). Générer avec : openssl rand -base64 48',
      critique: true,
    },
    {
      cle: 'FILE_ENCRYPTION_KEY',
      libelle: 'Clé de chiffrement des documents',
      ok: chiffrement.ok,
      detail: chiffrement.detail,
      critique: true,
    },
    {
      cle: 'DATABASE_URL',
      libelle: 'Base de données',
      ok: Boolean(process.env.DATABASE_URL),
      detail: process.env.DATABASE_URL ? 'Configurée.' : 'DATABASE_URL absent.',
      critique: true,
    },
    {
      cle: 'MAIL_DRIVER',
      libelle: 'Envoi de documents au client',
      ok: (process.env.MAIL_DRIVER ?? 'journal') === 'smtp' && Boolean(process.env.SMTP_HOST),
      detail:
        (process.env.MAIL_DRIVER ?? 'journal') === 'smtp' && process.env.SMTP_HOST
          ? 'Messagerie configurée.'
          : "Messagerie non configurée : les devis se transmettent manuellement depuis le lien PDF.",
      critique: false,
    },
  ];
}

/** Points critiques non satisfaits, pour bloquer proprement une opération. */
export function blocagesConfiguration(): PointConfiguration[] {
  return verifierConfiguration().filter((point) => point.critique && !point.ok);
}
