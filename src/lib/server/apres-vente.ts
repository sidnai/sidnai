/**
 * Suivi après installation.
 *
 * Règle métier V1 (§7.4) : aucune visite d'entretien programmée pendant les
 * trois premières années ; un rappel est déclenché à partir du début de la
 * 4e année suivant la mise en service, puis chaque année.
 *
 * Cette règle est COMMERCIALE : elle ne constitue pas une obligation légale et
 * le CRM ne doit jamais la présenter comme telle. Elle reste paramétrable.
 */

import { prisma } from '@/lib/db';
import { getCrmSettings } from './settings';

/** Date du rappel pour une année donnée, à partir de la mise en service. */
export function dateRappelEntretien(miseEnService: Date, annee: number): Date {
  const date = new Date(miseEnService.getTime());
  date.setFullYear(date.getFullYear() + annee - 1);
  return date;
}

/**
 * Crée les rappels d'entretien à partir de la date de mise en service.
 * @param nombreAnnees nombre d'échéances à planifier d'avance
 */
export async function planifierRappelsEntretien(
  installationId: string,
  miseEnService: Date,
  nombreAnnees = 5,
): Promise<number> {
  const settings = await getCrmSettings();
  const premiereAnnee = settings.maintenanceFirstReminderYear;

  const existants = await prisma.maintenanceReminder.findMany({
    where: { installationId },
    select: { year: true },
  });
  const deja = new Set(existants.map((r) => r.year));

  const aCreer: Array<{ installationId: string; dueDate: Date; year: number; note: string }> = [];
  const derniereAnnee = settings.maintenanceRecurring ? premiereAnnee + nombreAnnees - 1 : premiereAnnee;

  for (let annee = premiereAnnee; annee <= derniereAnnee; annee += 1) {
    if (deja.has(annee)) continue;
    aCreer.push({
      installationId,
      dueDate: dateRappelEntretien(miseEnService, annee),
      year: annee,
      note:
        annee === premiereAnnee
          ? `Premier rappel d'entretien (début de la ${premiereAnnee}e année suivant la mise en service).`
          : 'Rappel annuel d’entretien.',
    });
  }

  if (aCreer.length === 0) return 0;
  await prisma.maintenanceReminder.createMany({ data: aCreer });
  return aCreer.length;
}

/** Rappels arrivés à échéance, pour le back-office. */
export async function rappelsEchus(reference: Date = new Date()) {
  return prisma.maintenanceReminder.findMany({
    where: { status: 'A_FAIRE', dueDate: { lte: reference } },
    include: {
      installation: {
        include: { opportunity: { include: { customer: true, property: true } } },
      },
    },
    orderBy: { dueDate: 'asc' },
  });
}
