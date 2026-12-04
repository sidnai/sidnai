/**
 * Recalcule la priorité (et, si elle manque, l'échéance de rappel) des
 * demandes existantes, après un changement des poids de
 * src/lib/prospection/priorite.ts ou pour les demandes antérieures au champ.
 *
 *   set -a; . ./.env; set +a
 *   npx tsx scripts/prospection/recalculer-priorites.mts            # simulation : n'écrit rien
 *   npx tsx scripts/prospection/recalculer-priorites.mts --ecrire   # applique
 *
 * La priorité est recalculée à partir du VERDICT STOCKÉ à la création de la
 * demande (champ Prospect.verdict). Une demande sans verdict stocké (créée
 * avant ce champ) garde sa priorité : le RFR n'étant jamais conservé, on ne
 * reconstitue pas un verdict qui pourrait être faux. Ces demandes sont
 * signalées en fin d'exécution.
 * L'échéance de rappel existante n'est jamais déplacée : seule une échéance
 * absente est calculée, à partir de la date de la demande (heure de Paris).
 */
import { PrismaClient } from '@prisma/client';
import { recalculerDemande } from '../../src/lib/prospection/priorite';

const prisma = new PrismaClient();
const ecrire = process.argv.includes('--ecrire');

async function main() {
  const demandes = await prisma.prospect.findMany({
    select: {
      id: true,
      verdict: true,
      profilEstime: true,
      existingHeating: true,
      canal: true,
      priorite: true,
      rappelAvant: true,
      createdAt: true,
    },
  });
  let modifiees = 0;
  let echeancesCalculees = 0;
  const sansVerdict: string[] = [];
  for (const d of demandes) {
    const r = recalculerDemande(d);
    if (r.sansVerdict) sansVerdict.push(d.id);
    if (!r.modifiee) continue;
    modifiees += 1;
    if (!d.rappelAvant) echeancesCalculees += 1;
    if (ecrire) await prisma.prospect.update({ where: { id: d.id }, data: { priorite: r.priorite, rappelAvant: r.rappelAvant } });
  }
  console.log(
    `${demandes.length} demande(s) examinée(s), ${modifiees} ${ecrire ? 'mise(s) à jour' : 'à mettre à jour (relancer avec --ecrire)'}` +
      ` dont ${echeancesCalculees} échéance(s) de rappel calculée(s).`,
  );
  if (sansVerdict.length > 0) {
    console.warn(
      `ATTENTION : ${sansVerdict.length} demande(s) sans verdict stocké : priorité laissée telle quelle ` +
        `(échéance calculée si elle manquait). À revoir à la main si besoin :\n  ${sansVerdict.join('\n  ')}`,
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
