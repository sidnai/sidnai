import Link from 'next/link';
import { ETAPES, cheminEtape, type EtapeCode } from '@/lib/parcours';

/**
 * Barre de progression du rendez-vous.
 * Le commercial doit savoir en permanence où il en est, et pouvoir revenir
 * en arrière d'un geste sans perdre sa saisie.
 */
export function Progression({
  opportuniteId,
  etapeCourante,
  etapesCompletes,
}: {
  opportuniteId: string;
  etapeCourante: EtapeCode;
  etapesCompletes: readonly EtapeCode[];
}) {
  const indexCourant = ETAPES.findIndex((e) => e.code === etapeCourante);

  return (
    <nav aria-label="Progression du rendez-vous" className="sans-impression -mx-4 mb-5 px-4">
      <ol className="defilement-x flex items-center gap-1 pb-1">
        {ETAPES.map((etape, index) => {
          const complete = etapesCompletes.includes(etape.code);
          const courante = etape.code === etapeCourante;
          const accessible = complete || index <= indexCourant;

          const base =
            'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold transition-colors';
          const style = courante
            ? 'bg-encre-900 text-white'
            : complete
              ? 'bg-menthe-100 text-menthe-700'
              : 'bg-white text-encre-300 border border-encre-100';

          const contenu = (
            <>
              <span
                aria-hidden
                className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black ${
                  courante ? 'bg-white/20' : complete ? 'bg-menthe-600 text-white' : 'bg-encre-50'
                }`}
              >
                {complete && !courante ? '✓' : index + 1}
              </span>
              {etape.libelleCourt}
            </>
          );

          return (
            <li key={etape.code}>
              {accessible ? (
                <Link
                  href={cheminEtape(opportuniteId, etape.segment)}
                  className={`${base} ${style}`}
                  aria-current={courante ? 'step' : undefined}
                >
                  {contenu}
                </Link>
              ) : (
                <span className={`${base} ${style}`}>{contenu}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Barre d'actions fixée en bas d'écran, à portée du pouce. */
export function BarreAction({
  children,
  aide,
}: {
  children: React.ReactNode;
  aide?: React.ReactNode;
}) {
  return (
    <div className="sans-impression sticky bottom-0 -mx-4 mt-6 border-t border-encre-100 bg-white/95 px-4 py-3 backdrop-blur zone-sure-bas">
      {aide && <p className="mb-2 text-center text-xs text-encre-500">{aide}</p>}
      <div className="flex gap-2">{children}</div>
    </div>
  );
}
