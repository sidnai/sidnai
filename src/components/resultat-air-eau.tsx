import Link from 'next/link';
import type { AirWaterSizingResult } from '@/lib/engines/sizing-air-water';
import { Alertes, Carte, LigneInfo } from '@/components/ui';

const STATUT_LIBELLE: Record<AirWaterSizingResult['status'], { texte: string; badge: string }> = {
  CONFORME: { texte: 'Conforme', badge: 'badge-succes' },
  VALIDATION_TECHNIQUE_REQUISE: { texte: 'Validation technique requise', badge: 'badge-alerte' },
  PARAMETRAGE_REQUIS: { texte: 'Paramétrage requis', badge: 'badge-danger' },
};

export function ResultatAirEau({
  resultat,
  opportuniteId,
  sizingId,
}: {
  resultat: AirWaterSizingResult;
  opportuniteId: string;
  /** Identifiant du dernier calcul enregistré, pour l'export PDF de la note. */
  sizingId?: string | null;
}) {
  const statut = STATUT_LIBELLE[resultat.status];
  const a = resultat.assumptions;

  return (
    <div className="space-y-4">
      <Carte
        titre="Note de dimensionnement"
        action={<span className={`badge ${statut.badge}`}>{statut.texte}</span>}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-encre-50 p-3 text-center">
              <p className="text-[11px] font-bold uppercase tracking-wide text-encre-500">Déperditions</p>
              <p className="montant mt-1 text-2xl font-black text-encre-900">
                {resultat.heatLossW !== null ? `${resultat.heatLossW} W` : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-encre-50 p-3 text-center">
              <p className="text-[11px] font-bold uppercase tracking-wide text-encre-500">Puissance requise</p>
              <p className="montant mt-1 text-2xl font-black text-encre-900">
                {resultat.requiredPowerW !== null ? `${resultat.requiredPowerW} W` : '—'}
              </p>
            </div>
          </div>

          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-wide text-encre-500">Hypothèses retenues</p>
            <LigneInfo label="Surface chauffée" valeur={a.heatedAreaM2 ? `${a.heatedAreaM2} m²` : null} />
            <LigneInfo label="Volume chauffé" valeur={a.volumeM3 ? `${a.volumeM3} m³` : null} />
            <LigneInfo
              label="Température de base"
              valeur={a.baseTempDeciC !== null ? `${(a.baseTempDeciC / 10).toFixed(1)} °C` : null}
            />
            <LigneInfo label="Source de la Tbase" valeur={a.baseTempSource} />
            <LigneInfo label="Consigne intérieure" valeur={a.indoorSetpointC ? `${a.indoorSetpointC} °C` : null} />
            <LigneInfo label="Écart de température" valeur={a.deltaTK !== null ? `${a.deltaTK} K` : null} />
            <LigneInfo
              label="Coefficient d'isolation"
              valeur={a.coefficientMilli !== null ? `${(a.coefficientMilli / 1000).toFixed(3)} W/(m³·K)` : null}
            />
            <LigneInfo label="Température de départ" valeur={a.flowTempC ? `${a.flowTempC} °C` : null} />
            <LigneInfo
              label="Alimentation"
              valeur={a.powerSupply === 'TRIPHASE' ? 'Triphasé' : a.powerSupply === 'MONOPHASE' ? 'Monophasé' : null}
            />
          </div>

          <p className="rounded-lg bg-encre-50 p-3 text-xs leading-relaxed text-encre-500">{resultat.method}</p>
        </div>
      </Carte>

      {resultat.candidates.length > 0 && (
        <Carte titre="Références envisageables">
          <div className="space-y-2">
            {resultat.candidates.map((candidate) => (
              <div
                key={candidate.product.id}
                className={`rounded-xl border p-3 ${
                  candidate.product.id === resultat.proposedProduct?.id
                    ? 'border-flamme-600 bg-flamme-50'
                    : 'border-encre-100'
                }`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-bold text-encre-900">{candidate.product.commercialRef}</p>
                  <span className={`badge ${candidate.suitable ? 'badge-succes' : 'badge-neutre'}`}>
                    {candidate.suitable ? 'Couvre le besoin' : 'Insuffisant'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-encre-500">{candidate.note}</p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-encre-500">
            Le CRM propose ; la sélection commerciale reste modifiable à l'étape suivante.
          </p>
        </Carte>
      )}

      <Alertes warnings={resultat.warnings} titre="Contrôles" />

      {sizingId && (
        <Link
          href={`/api/note-dimensionnement/${sizingId}/pdf`}
          target="_blank"
          rel="noopener"
          className="btn btn-secondaire btn-large"
        >
          Exporter la note de dimensionnement (PDF)
        </Link>
      )}

      <Link href={`/opportunites/${opportuniteId}/solution`} className="btn btn-principal btn-large">
        Continuer vers la solution
      </Link>
    </div>
  );
}
