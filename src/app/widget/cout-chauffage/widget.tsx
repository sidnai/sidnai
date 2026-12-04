'use client';

import { useState } from 'react';
import { eurosToCents, formatCentsCompact } from '@/lib/money';
import {
  ENERGIES_WIDGET,
  SaisieInvalide,
  arrondiDizaineEurosCents,
  estimerCoutChauffage,
  lireDecimal,
  messageEcart,
  type EnergieWidget,
  type ParametresCoutChauffage,
  type ResultatCoutChauffage,
} from '@/lib/prospection/cout-chauffage';

const nf = (n: number) => Math.round(n).toLocaleString('fr-FR');
/** Arrondi d'affichage à la dizaine d'euros : une estimation n'est pas un devis. */
const arrondi = (cents: number) => formatCentsCompact(arrondiDizaineEurosCents(cents));

function texteEcart(ecartCents: number): string {
  const m = messageEcart(ecartCents);
  if (m.type === 'COMPARABLE') return 'Coûts comparables.';
  if (m.type === 'ECONOMIE') return `Écart estimé : environ ${formatCentsCompact(m.ecartArrondiCents)} par an.`;
  return 'Avec ces valeurs, la pompe à chaleur ne réduirait pas votre facture.';
}

function BoutonEligibilite({ lien }: { lien: string }) {
  return (
    <a href={lien} target="_blank" rel="noopener" className="btn btn-principal btn-large mt-4 w-full">
      Vérifier mon éligibilité
    </a>
  );
}

export function WidgetCoutChauffage({
  parametres,
  lienEligibilite,
  raison,
}: {
  parametres: ParametresCoutChauffage | null;
  lienEligibilite: string;
  raison: string;
}) {
  const [energie, setEnergie] = useState<EnergieWidget>('FIOUL');
  const [mode, setMode] = useState<'QUANTITE' | 'FACTURE'>('QUANTITE');
  const [valeur, setValeur] = useState('');
  const [surface, setSurface] = useState('');
  const [resultat, setResultat] = useState<ResultatCoutChauffage | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  if (!parametres) {
    return (
      <div className="mt-3" role="status">
        <p className="rounded-lg bg-encre-50 p-3 text-sm text-encre-700">
          Simulateur en cours de paramétrage. Vous pouvez dès maintenant vérifier si votre foyer peut bénéficier d’une
          pompe à chaleur, avec les aides auxquelles votre foyer pourrait avoir droit, selon ses revenus.
        </p>
        <BoutonEligibilite lien={lienEligibilite} />
      </div>
    );
  }

  const unite = ENERGIES_WIDGET[energie];

  function calculer(e: React.FormEvent) {
    e.preventDefault();
    setErreur(null);
    setResultat(null);
    const s = lireDecimal(surface);
    if (s === null || s <= 0) return setErreur('Indiquez la surface chauffée en m².');
    try {
      let saisie: Parameters<typeof estimerCoutChauffage>[0]['saisie'];
      if (mode === 'QUANTITE') {
        const q = lireDecimal(valeur);
        if (q === null || q <= 0) return setErreur(`Indiquez votre consommation en ${unite.uniteLongue}.`);
        saisie = { mode, quantite: q };
      } else {
        let f: number;
        try {
          f = eurosToCents(valeur);
        } catch {
          return setErreur('Indiquez le montant annuel de vos factures en euros.');
        }
        saisie = { mode, factureCents: f };
      }
      setResultat(estimerCoutChauffage({ energie, saisie, surfaceM2: s }, parametres!));
    } catch (err) {
      setErreur(err instanceof SaisieInvalide ? err.message : 'Calcul impossible avec ces valeurs.');
    }
  }

  return (
    <div className="mt-3">
      <form onSubmit={calculer} className="space-y-3" noValidate>
        <label className="block">
          <span className="etiquette">Votre chauffage actuel</span>
          <select
            className="champ"
            value={energie}
            onChange={(e) => {
              setEnergie(e.target.value as EnergieWidget);
              setResultat(null);
            }}
          >
            {Object.entries(ENERGIES_WIDGET).map(([cle, v]) => (
              <option key={cle} value={cle}>
                {v.libelle}
              </option>
            ))}
          </select>
        </label>

        <fieldset>
          <legend className="etiquette">Vous connaissez plutôt…</legend>
          <div className="flex flex-wrap gap-2 text-sm">
            {(
              [
                ['QUANTITE', `votre consommation (${unite.unite})`],
                ['FACTURE', 'le montant de vos factures (€)'],
              ] as const
            ).map(([v, l]) => (
              <label key={v} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="mode"
                  value={v}
                  checked={mode === v}
                  onChange={() => {
                    setMode(v);
                    setResultat(null);
                  }}
                />
                {l}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="etiquette">{mode === 'QUANTITE' ? `Consommation (${unite.uniteLongue})` : 'Factures (€ par an)'}</span>
            <input
              className="champ"
              inputMode="decimal"
              name="valeur"
              value={valeur}
              onChange={(e) => setValeur(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="etiquette">Surface chauffée (m²)</span>
            <input
              className="champ"
              inputMode="decimal"
              name="surface"
              value={surface}
              onChange={(e) => setSurface(e.target.value)}
            />
          </label>
        </div>

        {erreur && (
          <p className="text-sm font-semibold text-rubis-700" role="alert">
            {erreur}
          </p>
        )}
        <button type="submit" className="btn btn-sombre w-full">
          Estimer
        </button>
      </form>

      {resultat && (
        <div className="mt-4 rounded-xl border border-encre-100 p-3" role="status" aria-live="polite">
          <dl className="grid grid-cols-2 gap-3 text-center">
            <div>
              <dt className="text-xs text-encre-500">Aujourd’hui ({ENERGIES_WIDGET[energie].libelle.toLowerCase()})</dt>
              <dd className="text-xl font-bold" data-testid="cout-actuel">
                ≈ {arrondi(resultat.coutActuelCents)} / an
              </dd>
            </div>
            <div>
              <dt className="text-xs text-encre-500">Avec une PAC air/eau</dt>
              <dd className="text-xl font-bold text-menthe-700" data-testid="cout-pac">
                ≈ {arrondi(resultat.coutPacCents)} / an
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-center text-sm" data-testid="ecart">
            {texteEcart(resultat.ecartCents)}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-encre-500">
            Estimation indicative, hors abonnements et entretien, pour {nf(resultat.besoinUtileKwh)} kWh de chaleur
            utile par an ({nf(resultat.kwhParM2)} kWh achetés par m²). Prix : {parametres.sourcePrix}. Le résultat
            réel dépend du logement, du réglage et de l’usage ; seule une visite technique de {raison} permet un
            dimensionnement et un devis.
          </p>
        </div>
      )}

      <BoutonEligibilite lien={lienEligibilite} />
    </div>
  );
}
