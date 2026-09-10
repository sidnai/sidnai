import { prisma } from '@/lib/db';
import { Carte, ParametrageRequis } from '@/components/ui';
import { FormulaireLigne } from '@/components/admin/formulaire-ligne';
import { modifierMontantAide, renseignerOperateurCee } from '../actions';
import { formatCents } from '@/lib/money';
import { PROFILE_META } from '@/lib/engines/aids';

export const dynamic = 'force-dynamic';

export default async function AdminAides() {
  const schemes = await prisma.aidScheme.findMany({
    where: { active: true },
    include: { amounts: { orderBy: { profile: 'asc' } }, thresholds: true },
    orderBy: [{ type: 'asc' }, { code: 'asc' }],
  });

  const plafonds = schemes.find((s) => s.code === 'PLAFONDS_RESSOURCES');
  const baremes = schemes.filter((s) => s.code !== 'PLAFONDS_RESSOURCES');

  return (
    <div className="space-y-4">
      {baremes.map((scheme) => (
        <Carte
          key={scheme.id}
          titre={scheme.label}
          action={<span className="badge badge-neutre">v{scheme.version}</span>}
        >
          {scheme.sourceReference && <p className="mb-2 text-xs text-encre-500">Source : {scheme.sourceReference}</p>}
          {scheme.notes && <p className="mb-3 text-xs text-ambre-700">{scheme.notes}</p>}

          {scheme.type === 'CEE' && !scheme.operator && (
            <div className="mb-3">
              <ParametrageRequis>
                Le montant en euros d'une prime CEE dépend du contrat avec l'obligé ou le délégataire. Renseignez
                l'opérateur et la campagne active avant toute mise en production.
              </ParametrageRequis>
            </div>
          )}

          {scheme.type === 'CEE' && (
            <div className="mb-4 rounded-xl bg-encre-50 p-3">
              <FormulaireLigne action={renseignerOperateurCee} libelleBouton="Enregistrer">
                <input type="hidden" name="id" value={scheme.id} />
                <div className="grid gap-2 sm:grid-cols-3">
                  <label>
                    <span className="etiquette">Opérateur / délégataire</span>
                    <input name="operator" className="champ" defaultValue={scheme.operator ?? ''} />
                  </label>
                  <label>
                    <span className="etiquette">Campagne</span>
                    <input name="campaign" className="champ" defaultValue={scheme.campaign ?? ''} />
                  </label>
                  <label>
                    <span className="etiquette">Preuve du barème</span>
                    <input name="sourceReference" className="champ" defaultValue={scheme.sourceReference ?? ''} />
                  </label>
                </div>
              </FormulaireLigne>
            </div>
          )}

          <div className="space-y-3">
            {scheme.amounts.map((montant) => (
              <div key={montant.id} className="rounded-xl border border-encre-100 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span
                    className="badge"
                    style={{
                      backgroundColor: PROFILE_META[montant.profile].hex,
                      color: PROFILE_META[montant.profile].textHex,
                    }}
                  >
                    {PROFILE_META[montant.profile].shortLabel}
                  </span>
                  {montant.note && <span className="text-xs text-encre-500">{montant.note}</span>}
                </div>
                <FormulaireLigne action={modifierMontantAide}>
                  <input type="hidden" name="id" value={montant.id} />
                  <label className="block w-40">
                    <span className="etiquette">Montant (€)</span>
                    <input
                      name="amountEuros"
                      required
                      inputMode="decimal"
                      className="champ"
                      defaultValue={(montant.amountCents / 100).toString()}
                    />
                  </label>
                </FormulaireLigne>
                {montant.reductionBelowAreaM2 !== null && montant.reductionBelowAreaCents !== null && (
                  <p className="mt-2 text-xs text-encre-500">
                    Décote de {formatCents(montant.reductionBelowAreaCents)} en dessous de{' '}
                    {montant.reductionBelowAreaM2} m². Plein barème de {montant.minAreaM2} à {montant.maxAreaM2} m².
                    Au-delà : aucun calcul automatique.
                  </p>
                )}
              </div>
            ))}
          </div>
        </Carte>
      ))}

      {plafonds && (
        <Carte titre={plafonds.label} action={<span className="badge badge-succes">Vérifié</span>}>
          <p className="mb-3 text-xs text-encre-500">Source : {plafonds.sourceReference}</p>
          <div className="defilement-x">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b border-encre-100 text-left text-xs uppercase tracking-wide text-encre-500">
                  <th className="py-2">Personnes</th>
                  <th className="py-2">Zone</th>
                  <th className="py-2 text-right">Bleu</th>
                  <th className="py-2 text-right">Jaune</th>
                  <th className="py-2 text-right">Violet</th>
                </tr>
              </thead>
              <tbody>
                {plafonds.thresholds
                  .slice()
                  .sort((a, b) =>
                    a.ileDeFrance === b.ileDeFrance
                      ? (a.peopleCount ?? 99) - (b.peopleCount ?? 99)
                      : Number(b.ileDeFrance) - Number(a.ileDeFrance),
                  )
                  .map((ligne) => (
                    <tr key={ligne.id} className="border-b border-encre-100 last:border-0">
                      <td className="py-1.5">{ligne.isIncrement ? 'par pers. suppl.' : ligne.peopleCount}</td>
                      <td className="py-1.5 text-xs text-encre-500">{ligne.ileDeFrance ? 'IDF' : 'Hors IDF'}</td>
                      <td className="montant py-1.5 text-right">{formatCents(ligne.bleuMaxCents)}</td>
                      <td className="montant py-1.5 text-right">{formatCents(ligne.jauneMaxCents)}</td>
                      <td className="montant py-1.5 text-right">{formatCents(ligne.violetMaxCents)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-encre-500">
            Profil ROSE : revenu fiscal de référence strictement supérieur au plafond Violet correspondant.
          </p>
        </Carte>
      )}
    </div>
  );
}
