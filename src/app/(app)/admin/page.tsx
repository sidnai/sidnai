import Link from 'next/link';
import { prisma } from '@/lib/db';
import { Carte } from '@/components/ui';

export const dynamic = 'force-dynamic';

/**
 * Vue d'ensemble : ce qui reste à renseigner avant une mise en production.
 * Cet écran matérialise les « PARAMÉTRAGE / VALIDATION REQUIS » du projet.
 */
export default async function AdminAccueil() {
  const [parametresAValider, textesAValider, coefficientsVides, zonesNonValidees, ceeSansOperateur, produitsSansPerf] =
    await Promise.all([
      prisma.setting.findMany({ where: { requiresValidation: true, value: '' }, orderBy: { category: 'asc' } }),
      prisma.textTemplate.findMany({ where: { requiresLegalValidation: true, validatedAt: null } }),
      prisma.sizingCoefficient.findMany({ where: { active: true, coefficientMilli: null } }),
      prisma.climateBaseTemperature.findMany({
        where: { active: true, allowedForAirWater: true, technicallyValidated: false },
      }),
      prisma.aidScheme.findMany({ where: { type: 'CEE', active: true, operator: null } }),
      prisma.product.count({
        where: { active: true, family: 'PAC_AIR_EAU_GROUPE_EXTERIEUR', performancePoints: { none: {} } },
      }),
    ]);

  const points: Array<{ titre: string; detail: string; lien: string; nombre: number }> = [
    {
      titre: 'Coefficients de déperdition à renseigner',
      detail:
        "Le cahier des charges ne fournit aucun coefficient. Tant qu'ils sont vides, le dimensionnement affiche « PARAMÉTRAGE / VALIDATION REQUIS » et ne propose aucune machine.",
      lien: '/admin/dimensionnement',
      nombre: coefficientsVides.length,
    },
    {
      titre: 'Table de température de base Air/Eau à valider',
      detail:
        "La note opposable BAR-TH-171 exige une table Tbase validée par le référent technique. Les zones H1/H2/H3 d'un guide commercial ne conviennent pas.",
      lien: '/admin/dimensionnement',
      nombre: zonesNonValidees.length,
    },
    {
      titre: 'Barème CEE sans opérateur ni campagne',
      detail:
        "Le montant en euros d'une prime CEE dépend du contrat avec l'obligé ou le délégataire. À adosser à une campagne active avant production.",
      lien: '/admin/aides',
      nombre: ceeSansOperateur.length,
    },
    {
      titre: 'Textes contractuels à valider',
      detail:
        "Garantie commerciale, CGV et mentions légales n'apparaissent pas sur les devis tant qu'ils ne sont pas validés.",
      lien: '/admin/textes',
      nombre: textesAValider.length,
    },
    {
      titre: 'Paramètres d’entreprise à compléter',
      detail: 'Coordonnées, SIRET, qualification RGE, assurance et taux de TVA applicable.',
      lien: '/admin/parametres',
      nombre: parametresAValider.length,
    },
    {
      titre: 'Références sans puissance disponible documentée',
      detail:
        "Sans point de performance constructeur, le dimensionnement compare à la puissance nominale et affiche « VALIDATION TECHNIQUE REQUISE ».",
      lien: '/admin/produits',
      nombre: produitsSansPerf,
    },
  ].filter((point) => point.nombre > 0);

  return (
    <div className="space-y-4">
      {points.length === 0 ? (
        <div className="alerte alerte-succes">
          Tous les points de paramétrage identifiés sont renseignés.
        </div>
      ) : (
        <Carte titre={`${points.length} point(s) à traiter avant mise en production`}>
          <ul className="space-y-3">
            {points.map((point) => (
              <li key={point.titre} className="rounded-xl border border-ambre-100 bg-ambre-50 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ambre-700">{point.titre}</p>
                    <p className="mt-0.5 text-xs text-ambre-700/90">{point.detail}</p>
                  </div>
                  <span className="badge badge-alerte shrink-0">{point.nombre}</span>
                </div>
                <Link href={point.lien} className="btn btn-secondaire mt-2 text-xs">
                  Renseigner
                </Link>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      <Carte titre="Principe de versionnage">
        <p className="text-sm text-encre-500">
          Modifier un tarif ou un barème crée une nouvelle version datée et clôture l'ancienne. Un devis déjà émis
          conserve les montants et références applicables au moment de sa création : rien n'est modifié
          rétroactivement.
        </p>
      </Carte>
    </div>
  );
}
