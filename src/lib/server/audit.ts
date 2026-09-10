/**
 * Journalisation. Toute modification de barème, tarif, texte ou paramètre est
 * tracée : ancienne valeur, nouvelle valeur, utilisateur, date/heure, motif.
 */

import 'server-only';
import { prisma } from '@/lib/db';
import type { Prisma } from '@prisma/client';

export interface AuditEntry {
  userId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
}

export async function audit(entry: AuditEntry): Promise<void> {
  await prisma.auditLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      before: (entry.before ?? null) as Prisma.InputJsonValue,
      after: (entry.after ?? null) as Prisma.InputJsonValue,
      reason: entry.reason ?? null,
      ipAddress: entry.ipAddress ?? null,
    },
  });
}
