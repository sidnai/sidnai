import { formatCents, formatCentsCompact } from '@/lib/money';
import { AIDS_DISCLAIMER } from '@/lib/engines/aids';

export interface DonneesFinancieres {
  catalogPriceCents: number;
  discountLabel: string | null;
  discountAmountCents: number;
  priceAfterDiscountCents: number;
  mprAmountCents: number;
  ceeAmountCents: number;
  remainingCostCents: number;
  quoteExpiresAt: Date;
  discountExpiresAt: Date | null;
}

const dateFr = (date: Date) =>
  date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

function Ligne({
  libelle,
  montant,
  detail,
  negatif,
  fort,
}: {
  libelle: string;
  montant: number;
  detail?: string;
  negatif?: boolean;
  fort?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <p className={`text-sm ${fort ? 'font-bold text-white' : 'text-encre-300'}`}>{libelle}</p>
        {detail && <p className="mt-0.5 text-xs text-encre-500">{detail}</p>}
      </div>
      <p
        className={`montant shrink-0 text-right ${
          fort ? 'text-lg font-bold text-white' : negatif ? 'text-base font-semibold text-menthe-500' : 'text-base font-semibold text-encre-100'
        }`}
      >
        {negatif ? '− ' : ''}
        {formatCentsCompact(montant)}
      </p>
    </div>
  );
}

/**
 * Bloc financier du projet, dans l'ORDRE D'AFFICHAGE OBLIGATOIRE :
 * prix catalogue, remise commerciale, prix après remise, MaPrimeRénov',
 * CEE, puis le reste à charge en élément visuel principal.
 *
 * Cet écran est montré au client : il doit être immédiatement compréhensible.
 */
export function BlocFinancier({
  donnees,
  compact = false,
}: {
  donnees: DonneesFinancieres;
  compact?: boolean;
}) {
  const aidesTotal = donnees.mprAmountCents + donnees.ceeAmountCents;

  return (
    <div className="overflow-hidden rounded-2xl bg-encre-950 shadow-xl">
      <div className="px-5 pt-5">
        <p className="text-[11px] font-bold uppercase tracking-widest text-encre-500">Votre projet</p>

        <div className="mt-3 divide-y divide-white/5">
          <Ligne libelle="Prix catalogue" montant={donnees.catalogPriceCents} />

          {donnees.discountAmountCents > 0 && (
            <Ligne
              libelle={donnees.discountLabel ?? 'Remise commerciale'}
              montant={donnees.discountAmountCents}
              negatif
              detail={
                donnees.discountExpiresAt
                  ? `Remise valable jusqu'au ${dateFr(donnees.discountExpiresAt)}`
                  : undefined
              }
            />
          )}

          <Ligne libelle="Prix après remise" montant={donnees.priceAfterDiscountCents} fort />

          <Ligne libelle="MaPrimeRénov' estimée" montant={donnees.mprAmountCents} negatif />
          <Ligne libelle="Prime CEE estimée" montant={donnees.ceeAmountCents} negatif />
        </div>
      </div>

      {/* Le reste à charge est l'information financière la plus visible. */}
      <div className="mt-4 bg-gradient-to-br from-flamme-600 to-flamme-700 px-5 py-6 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/80">Reste à charge</p>
        <p className="montant mt-1 text-5xl font-black leading-none text-white sm:text-6xl">
          {formatCentsCompact(donnees.remainingCostCents)}
        </p>
        <p className="mt-2 text-xs font-semibold text-white/80">
          TTC, après déduction de {formatCents(aidesTotal)} d'aides
        </p>
      </div>

      {!compact && (
        <div className="space-y-1.5 px-5 py-4">
          <p className="text-[11px] leading-relaxed text-encre-500">{AIDS_DISCLAIMER}</p>
          <p className="text-[11px] leading-relaxed text-encre-500">
            Devis valable jusqu'au {dateFr(donnees.quoteExpiresAt)}.
            {donnees.discountExpiresAt &&
              ` ${donnees.discountLabel ?? 'Remise commerciale'} valable jusqu'au ${dateFr(donnees.discountExpiresAt)}.`}
          </p>
        </div>
      )}
    </div>
  );
}

/** Rappel : la remise commerciale n'est jamais une aide publique. */
export function MentionRemiseCommerciale({ libelle }: { libelle: string }) {
  return (
    <p className="text-xs leading-relaxed text-encre-500">
      «&nbsp;{libelle}&nbsp;» est une remise accordée par l'entreprise. Elle ne constitue ni MaPrimeRénov', ni une
      prime CEE, ni une subvention publique, ni une aide de l'État.
    </p>
  );
}
