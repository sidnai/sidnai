import type { QuoteCheckReport } from '@/lib/engines/quote-checks';
import { Carte } from '@/components/ui';

const ICONE = { OK: '✓', ATTENTION: '!', BLOQUANT: '✕' } as const;
const CLASSE = {
  OK: 'bg-menthe-100 text-menthe-700',
  ATTENTION: 'bg-ambre-100 text-ambre-700',
  BLOQUANT: 'bg-rubis-100 text-rubis-700',
} as const;

/** Contrôles de cohérence exécutés avant de permettre la signature (§29). */
export function ControlesDevis({ rapport }: { rapport: QuoteCheckReport }) {
  return (
    <Carte
      titre="Contrôles avant signature"
      action={
        <span className={`badge ${rapport.canSign ? 'badge-succes' : 'badge-danger'}`}>
          {rapport.canSign ? 'Signature possible' : `${rapport.blockingCount} blocage(s)`}
        </span>
      }
    >
      <ul className="space-y-2">
        {rapport.checks.map((check) => (
          <li key={check.code} className="flex gap-3">
            <span
              aria-hidden
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-black ${CLASSE[check.status]}`}
            >
              {ICONE[check.status]}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-encre-900">{check.label}</p>
              <p className="text-xs text-encre-500">{check.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </Carte>
  );
}
