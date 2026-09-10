/**
 * Stockage documentaire chiffré.
 *
 * Les documents manipulés sont sensibles : avis d'imposition, pièces
 * d'identité, fiches de paie. Ils ne sont JAMAIS déposés dans un bucket
 * public et ne sont jamais servis par une URL devinable.
 *
 * V1 : chiffrement AES-256-GCM au repos, fichiers nommés par identifiant
 * opaque, servis uniquement via une route authentifiée qui vérifie les droits.
 * Le pilote `s3` (phase 2) réutilisera la même interface.
 */

import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

function encryptionKey(): Buffer {
  const raw = process.env.FILE_ENCRYPTION_KEY;
  if (!raw) throw new Error('FILE_ENCRYPTION_KEY manquant : impossible de stocker un document.');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('FILE_ENCRYPTION_KEY doit être une clé AES-256 de 32 octets encodée en base64.');
  }
  return key;
}

function storageRoot(): string {
  return path.resolve(process.env.STORAGE_LOCAL_PATH ?? './storage');
}

/** Empêche toute traversée de chemin à partir d'une clé de stockage. */
function resolveKeyPath(storageKey: string): string {
  if (!/^[a-z0-9-]+\/[a-z0-9-]+\.enc$/i.test(storageKey)) {
    throw new Error('Clé de stockage invalide.');
  }
  const resolved = path.resolve(storageRoot(), storageKey);
  if (!resolved.startsWith(storageRoot() + path.sep)) {
    throw new Error('Clé de stockage hors du répertoire autorisé.');
  }
  return resolved;
}

export interface StoredFile {
  storageKey: string;
  sizeBytes: number;
  /** SHA-256 du contenu EN CLAIR : intégrité et détection de doublon. */
  contentHash: string;
}

export async function storeFile(
  content: Buffer,
  options: { prefix: string },
): Promise<StoredFile> {
  const key = encryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(content), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const prefix = options.prefix.replace(/[^a-z0-9-]/gi, '').toLowerCase() || 'divers';
  const storageKey = `${prefix}/${randomUUID()}.enc`;
  const target = resolveKeyPath(storageKey);

  await mkdir(path.dirname(target), { recursive: true });
  // Format : [IV (12)][tag (16)][données chiffrées]
  await writeFile(target, Buffer.concat([iv, authTag, encrypted]), { mode: 0o600 });

  return {
    storageKey,
    sizeBytes: content.byteLength,
    contentHash: createHash('sha256').update(content).digest('hex'),
  };
}

export async function readStoredFile(storageKey: string): Promise<Buffer> {
  const raw = await readFile(resolveKeyPath(storageKey));
  const iv = raw.subarray(0, IV_LENGTH);
  const authTag = raw.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const encrypted = raw.subarray(IV_LENGTH + TAG_LENGTH);

  const decipher = createDecipheriv(ALGORITHM, encryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

export async function deleteStoredFile(storageKey: string): Promise<void> {
  try {
    await unlink(resolveKeyPath(storageKey));
  } catch {
    // Fichier déjà absent : l'archivage logique reste la source de vérité.
  }
}

/** Types de fichiers acceptés à l'import (iPhone inclus : HEIC, PDF scannés). */
export const ACCEPTED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
] as const;

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;

export function validateUpload(mimeType: string, sizeBytes: number): string | null {
  if (!ACCEPTED_MIME_TYPES.includes(mimeType as (typeof ACCEPTED_MIME_TYPES)[number])) {
    return `Format non accepté (${mimeType}). Formats acceptés : photos JPEG/PNG/HEIC et PDF.`;
  }
  if (sizeBytes > MAX_FILE_SIZE_BYTES) {
    return `Fichier trop volumineux (${Math.round(sizeBytes / 1024 / 1024)} Mo). Maximum : 20 Mo.`;
  }
  return null;
}
