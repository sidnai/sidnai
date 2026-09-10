import Link from 'next/link';
import type { AirAirSizingResult } from '@/lib/engines/sizing-air-air';
import { Alertes, Carte } from '@/components/ui';

export function ResultatAirAir({ resultat, opportuniteId }: { resultat: AirAirSizingResult; opportuniteId: string }) {
  const conforme = resultat.status === 'CONFORME';

  return (
    <div className="space-y-4">
      <Carte titre="Proposition Air/Air">
        {resultat.rooms.length === 0 ? (
          <p className="text-sm text-encre-500">Ajoutez au moins une pièce pour lancer le calcul.</p>
        ) : (
          <div className="space-y-3">
            {resultat.rooms.map((room) => (
              <div key={room.roomId} className="rounded-xl border border-encre-100 p-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-bold text-encre-900">{room.roomName}</p>
                  <p className="montant text-sm font-semibold text-encre-700">
                    {room.requiredPowerW !== null ? `${room.requiredPowerW} W` : '—'}
                  </p>
                </div>
                <p className="mt-1 text-xs text-encre-500">{room.note}</p>
                {(room.selectedProduct ?? room.proposedProduct) && (
                  <p className="mt-1.5 text-xs font-semibold text-encre-700">
                    {(room.selectedProduct ?? room.proposedProduct)!.commercialRef}
                    {room.selectedProduct && <span className="ml-1 text-flamme-600">(choix du commercial)</span>}
                  </p>
                )}
              </div>
            ))}

            {resultat.proposedOutdoorUnit && resultat.configuration === 'MULTI_SPLIT' && (
              <div className="rounded-xl bg-encre-950 p-4 text-white">
                <p className="text-[11px] font-bold uppercase tracking-widest text-encre-300">Groupe extérieur</p>
                <p className="mt-1 text-base font-bold">{resultat.proposedOutdoorUnit.commercialRef}</p>
                <p className="mt-0.5 text-xs text-encre-300">
                  {resultat.proposedOutdoorUnit.brand} {resultat.proposedOutdoorUnit.range} ·{' '}
                  {resultat.proposedOutdoorUnit.maxIndoorUnits} unités max ·{' '}
                  {(resultat.proposedOutdoorUnit.heatingPowerW ?? 0) / 1000} kW
                </p>
              </div>
            )}
          </div>
        )}
      </Carte>

      <Alertes warnings={resultat.warnings} titre="Contrôles" />

      {conforme && (
        <Link href={`/opportunites/${opportuniteId}/solution`} className="btn btn-principal btn-large">
          Continuer vers la solution
        </Link>
      )}
    </div>
  );
}
