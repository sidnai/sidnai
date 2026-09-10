import { prisma } from '@/lib/db';
import { Carte } from '@/components/ui';
import { FormulaireLigne } from '@/components/admin/formulaire-ligne';
import { modifierRemise, modifierTarif } from '../actions';
import { formatCents } from '@/lib/money';

export const dynamic = 'force-dynamic';

const LIBELLE_KIND: Record<string, string> = { BASE: 'Prix de base', OPTION: 'Option', SERVICE: 'Service' };

export default async function AdminTarifs() {
  const [tarifs, remise, historique] = await Promise.all([
    prisma.priceRule.findMany({ where: { active: true }, orderBy: [{ systemType: 'asc' }, { kind: 'asc' }, { code: 'asc' }] }),
    prisma.discount.findFirst({ where: { active: true }, orderBy: { version: 'desc' } }),
    prisma.priceRule.findMany({ where: { active: false }, orderBy: { validUntil: 'desc' }, take: 10 }),
  ]);

  const groupes = [
    { titre: 'Air/Eau', regles: tarifs.filter((t) => t.systemType === 'AIR_EAU') },
    { titre: 'Air/Air', regles: tarifs.filter((t) => t.systemType === 'AIR_AIR') },
    { titre: 'Services', regles: tarifs.filter((t) => t.systemType === null) },
  ];

  return (
    <div className="space-y-4">
      {remise && (
        <Carte titre="Remise commerciale" action={<span className="badge badge-neutre">Version {remise.version}</span>}>
          <p className="mb-3 text-sm text-encre-500">
            Le prix catalogue est majoré du montant de la remise, puis la remise est appliquée pour retomber sur le
            prix de vente réel. Le libellé doit rester explicitement commercial.
          </p>
          <FormulaireLigne action={modifierRemise}>
            <input type="hidden" name="id" value={remise.id} />
            <div className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem]">
              <label>
                <span className="etiquette">Libellé affiché sur le devis</span>
                <input name="label" required maxLength={160} className="champ" defaultValue={remise.label} />
              </label>
              <label>
                <span className="etiquette">Montant (€)</span>
                <input
                  name="amountEuros"
                  required
                  inputMode="decimal"
                  className="champ"
                  defaultValue={(remise.amountCents / 100).toString()}
                />
              </label>
              <label>
                <span className="etiquette">Validité (jours)</span>
                <input
                  name="validityDays"
                  required
                  type="number"
                  min={1}
                  className="champ"
                  defaultValue={remise.validityDays}
                />
              </label>
            </div>
          </FormulaireLigne>
        </Carte>
      )}

      {groupes.map((groupe) =>
        groupe.regles.length === 0 ? null : (
          <Carte key={groupe.titre} titre={groupe.titre}>
            <div className="space-y-4">
              {groupe.regles.map((tarif) => (
                <div key={tarif.id} className="rounded-xl border border-encre-100 p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="badge badge-neutre">{LIBELLE_KIND[tarif.kind] ?? tarif.kind}</span>
                    <span className="font-mono text-xs text-encre-500">{tarif.code}</span>
                    <span className="badge badge-info">v{tarif.version}</span>
                  </div>
                  {tarif.description && <p className="mb-2 text-xs text-ambre-700">{tarif.description}</p>}
                  <FormulaireLigne action={modifierTarif}>
                    <input type="hidden" name="id" value={tarif.id} />
                    <div className="grid gap-2 sm:grid-cols-[1fr_9rem]">
                      <label>
                        <span className="etiquette">Libellé</span>
                        <input name="label" required maxLength={160} className="champ" defaultValue={tarif.label} />
                      </label>
                      <label>
                        <span className="etiquette">Montant TTC (€)</span>
                        <input
                          name="amountEuros"
                          required
                          inputMode="decimal"
                          className="champ"
                          defaultValue={(tarif.amountCents / 100).toString()}
                        />
                      </label>
                    </div>
                  </FormulaireLigne>
                </div>
              ))}
            </div>
          </Carte>
        ),
      )}

      {historique.length > 0 && (
        <Carte titre="Versions antérieures">
          <ul className="space-y-1.5">
            {historique.map((tarif) => (
              <li key={tarif.id} className="flex items-baseline justify-between gap-3 border-b border-encre-100 pb-1.5 text-sm last:border-0">
                <span className="text-encre-500">
                  {tarif.label} <span className="font-mono text-xs">v{tarif.version}</span>
                </span>
                <span className="montant shrink-0 text-encre-700">
                  {formatCents(tarif.amountCents)}
                  {tarif.validUntil && (
                    <span className="ml-2 text-xs text-encre-300">
                      jusqu'au {tarif.validUntil.toLocaleDateString('fr-FR')}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-encre-500">
            Les devis émis pendant la période de validité de ces versions conservent ces montants.
          </p>
        </Carte>
      )}
    </div>
  );
}
