/**
 * Rôles et permissions.
 *
 * Principe : le commercial n'a besoin d'aucun écran technique d'administration
 * pour réaliser une vente. Les écrans de paramétrage sont réservés à
 * l'administrateur ; le back-office et l'équipe technique voient les dossiers
 * signés sans pouvoir modifier les barèmes.
 */

import type { Role } from '@prisma/client';

export type Permission =
  | 'opportunity:read:own'
  | 'opportunity:read:all'
  | 'opportunity:write'
  | 'quote:create'
  | 'quote:sign'
  | 'document:read'
  | 'document:write'
  | 'document:review'
  | 'technical:read'
  | 'technical:validate'
  | 'admin:settings'
  | 'admin:catalog'
  | 'admin:pricing'
  | 'admin:aids'
  | 'admin:users'
  | 'audit:read'
  | 'prospect:manage';

const MATRIX: Record<Role, Permission[]> = {
  COMMERCIAL: [
    'opportunity:read:own',
    'opportunity:write',
    'quote:create',
    'quote:sign',
    'document:read',
    'document:write',
    'technical:read',
    'prospect:manage',
  ],
  ADMINISTRATIF: [
    'opportunity:read:all',
    'opportunity:write',
    'document:read',
    'document:write',
    'document:review',
    'technical:read',
    'prospect:manage',
  ],
  TECHNIQUE: ['opportunity:read:all', 'technical:read', 'technical:validate', 'document:read'],
  ADMINISTRATEUR: [
    'opportunity:read:all',
    'opportunity:write',
    'quote:create',
    'quote:sign',
    'document:read',
    'document:write',
    'document:review',
    'technical:read',
    'technical:validate',
    'admin:settings',
    'admin:catalog',
    'admin:pricing',
    'admin:aids',
    'admin:users',
    'audit:read',
    'prospect:manage',
  ],
};

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

export function assertCan(role: Role, permission: Permission): void {
  if (!can(role, permission)) {
    throw new Error(`Accès refusé : le rôle ${ROLE_LABELS[role]} ne dispose pas du droit « ${permission} ».`);
  }
}

export const ROLE_LABELS: Record<Role, string> = {
  COMMERCIAL: 'Commercial terrain',
  ADMINISTRATIF: 'Back-office administratif',
  TECHNIQUE: 'Équipe technique',
  ADMINISTRATEUR: 'Administrateur',
};

/**
 * Un commercial ne voit que ses dossiers lorsque le cloisonnement est activé.
 * Renvoie un filtre Prisma à appliquer aux requêtes d'opportunités.
 */
export function opportunityScope(
  role: Role,
  userId: string,
  enforceOwnerScope: boolean,
): { ownerId?: string } {
  if (role === 'COMMERCIAL' && enforceOwnerScope) return { ownerId: userId };
  return {};
}
