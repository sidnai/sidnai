import { PROFILE_META } from '@/lib/engines/aids';
import type { AidCalculationResult } from '@/lib/engines/aids';
import type { EngineWarning } from '@/lib/engines/types';
import type { FinancialBlock } from '@/lib/engines/financial';
import { formatCents } from '@/lib/money';
import { Alertes, Carte } from '@/components/ui';
import { BlocFinancier, MentionRemiseCommerciale } from '@/components/bloc-financier';
import { ChoixSysteme } from '@/components/choix-systeme';

export function ResultatAides({
  aids,
  financial,
  pricingWarnings,
  opportuniteId,
  heatedAreaM2,
}: {
  aids: AidCalculationResult;
  financial: FinancialBlock | null;
  pricingWarnings: readonly EngineWarning[];
  opportuniteId: string;
  heatedAreaM2: number | null;
}) {
  const profil = PROFILE_META[aids.profile];
  const toutesAlertes = [...aids.warnings, ...pricingWarnings, ...(financial?.warnings ?? [])];

  return (
    <div className="space-y-4">
      {/* Profil du ménage — élément très visuel du rendez-vous. */}
      <div
        className="rounded-2xl px-5 py-5 text-center shadow-lg"
        style={{ backgroundColor: profil.hex, color: profil.textHex }}
      >
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-80">Profil du ménage</p>
        <p className="mt-1 text-3xl font-black">{profil.shortLabel}</p>
        <p className="mt-0.5 text-sm font-medium opacity-90">{profil.label}</p>
      </div>

      <Carte titre="Aides estimées">
        <div className="divide-y divide-encre-100">
          {aids.lines.map((ligne) => (
            <div key={ligne.type} className="flex items-baseline justify-between gap-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-encre-900">{ligne.label}</p>
                {ligne.detail && <p className="mt-0.5 text-xs text-encre-500">{ligne.detail}</p>}
              </div>
              <p className="montant shrink-0 text-lg font-bold text-menthe-600">{formatCents(ligne.amountCents)}</p>
            </div>
          ))}
          <div className="flex items-baseline justify-between gap-4 pt-3">
            <p className="text-sm font-bold uppercase tracking-wide text-encre-700">Total des aides</p>
            <p className="montant text-2xl font-black text-menthe-600">{formatCents(aids.totalAidsCents)}</p>
          </div>
        </div>
        {heatedAreaM2 !== null && (
          <p className="mt-3 text-xs text-encre-500">Surface chauffée retenue : {heatedAreaM2} m².</p>
        )}
      </Carte>

      {financial && (
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-encre-500">
            Reste à charge prévisionnel — configuration de base, sans option
          </p>
          <BlocFinancier donnees={financial} />
          {financial.discountLabel && (
            <div className="mt-3">
              <MentionRemiseCommerciale libelle={financial.discountLabel} />
            </div>
          )}
        </div>
      )}

      <Alertes warnings={toutesAlertes} titre="À savoir" />

      <Carte titre="Quelle solution pour ce logement ?">
        <ChoixSysteme opportuniteId={opportuniteId} />
      </Carte>
    </div>
  );
}
