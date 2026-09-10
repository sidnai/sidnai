import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite, devisCourant, etapesCompletes } from '@/lib/server/opportunites';
import { calculerDevis, lireConfiguration } from '@/lib/server/devis';
import { Progression } from '@/components/progression';
import { Alertes, Carte } from '@/components/ui';
import { BlocFinancier, MentionRemiseCommerciale } from '@/components/bloc-financier';
import { OptionsCommerciales } from '@/components/options-commerciales';
import { PROFILE_META } from '@/lib/engines/aids';

export default async function PagePrix({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const { version } = devisCourant(opportunite);
  const configuration = lireConfiguration(version?.snapshot ?? null);
  const calcul = await calculerDevis(opportunite, configuration);

  const profil = calcul.aids ? PROFILE_META[calcul.aids.profile] : null;

  return (
    <div className="space-y-4">
      <Progression opportuniteId={id} etapeCourante="PRIX" etapesCompletes={etapesCompletes(opportunite)} />

      {/* Écran montré au client : le reste à charge doit sauter aux yeux. */}
      {calcul.financial ? (
        <>
          <BlocFinancier donnees={calcul.financial} />
          {calcul.financial.discountLabel && (
            <MentionRemiseCommerciale libelle={calcul.financial.discountLabel} />
          )}
        </>
      ) : (
        <div className="alerte alerte-bloquant">
          Le prix ne peut pas être établi : la configuration n'est pas couverte par les règles tarifaires actives.
        </div>
      )}

      <OptionsCommerciales
        opportuniteId={id}
        options={calcul.pricing.availableOptions}
        prixDeBase={calcul.pricing.baseLine?.totalCents ?? 0}
        libelleBase={calcul.pricing.baseLine?.label ?? null}
      />

      {profil && calcul.aids && (
        <Carte titre="Aides retenues">
          <div className="mb-3 flex items-center gap-2">
            <span
              className="badge"
              style={{ backgroundColor: profil.hex, color: profil.textHex }}
            >
              Profil {profil.shortLabel}
            </span>
            <span className="text-xs text-encre-500">{profil.label}</span>
          </div>
          <div className="divide-y divide-encre-100">
            {calcul.aids.lines.map((ligne) => (
              <div key={ligne.type} className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-sm text-encre-700">{ligne.label}</span>
                <span className="montant text-sm font-bold text-menthe-600">
                  {(ligne.amountCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })}
                </span>
              </div>
            ))}
          </div>
        </Carte>
      )}

      <Alertes warnings={calcul.warnings} titre="Contrôles" />

      <Link href={`/opportunites/${id}/devis`} className="btn btn-principal btn-large">
        Préparer le devis
      </Link>
    </div>
  );
}
