/**
 * Recalcule la priorité (et, si elle manque, l'échéance de rappel) des
 * demandes existantes, après un changement des poids de
 * src/lib/prospection/priorite.ts ou pour les demandes antérieures au champ.
 *
 *   set -a; . ./.env; set +a
 *   npx tsx scripts/prospection/recalculer-priorites.mts            # simulation : n'écrit rien
 *   npx tsx scripts/prospection/recalculer-priorites.mts --ecrire   # applique
 *
 * Le RFR n'étant jamais conservé, le verdict est reconstitué depuis le profil
 * estimé enregistré et les réponses stockées (verdictDepuisDemande).
 * L'échéance de rappel existante n'est jamais déplacée : seule une échéance
 * absente est calculée, à partir de la date de la demande.
 */
import { PrismaClient } from '@prisma/client';
import { calculerPriorite, echeanceRappel, verdictDepuisDemande } from '../../src/lib/prospection/priorite';

const prisma = new PrismaClient();
const ecrire = process.argv.includes('--ecrire');

async function main() {
  const demandes = await prisma.prospect.findMany({
    select: {
      id: true,
      profilEstime: true,
      proprietaireOccupant: true,
      maison: true,
      existingHeating: true,
      canal: true,
      priorite: true,
      rappelAvant: true,
      createdAt: true,
    },
  });
  let modifiees = 0;
  for (const d of demandes) {
    const priorite = calculerPriorite({
      profil: d.profilEstime,
      chauffage: d.existingHeating,
      verdict: verdictDepuisDemande(d),
      canal: d.canal,
    });
    const rappelAvant = d.rappelAvant ?? echeanceRappel(d.createdAt);
    if (priorite === d.priorite && d.rappelAvant) continue;
    modifiees += 1;
    if (ecrire) await prisma.prospect.update({ where: { id: d.id }, data: { priorite, rappelAvant } });
  }
  console.log(
    `${demandes.length} demande(s) examinée(s), ${modifiees} ${ecrire ? 'mise(s) à jour' : 'à mettre à jour (relancer avec --ecrire)'}.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
