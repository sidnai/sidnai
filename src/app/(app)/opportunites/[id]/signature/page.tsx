import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite, devisCourant, etapesCompletes } from '@/lib/server/opportunites';
import { calculerDevis, lireConfiguration } from '@/lib/server/devis';
import { getCrmSettings } from '@/lib/server/settings';
import { Progression } from '@/components/progression';
import { Carte, LigneInfo, Vide } from '@/components/ui';
import { ControlesDevis } from '@/components/controles-devis';
import { PadSignature } from '@/components/pad-signature';
import { FormulaireDateInstallation } from '@/components/formulaire-date-installation';
import { EnvoiDevis } from '@/components/envoi-devis';
import { messagerieConfiguree } from '@/lib/server/envoi';
import { formatCentsCompact } from '@/lib/money';

export default async function PageSignature({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const settings = await getCrmSettings();
  const { quote, version } = devisCourant(opportunite);

  if (!quote || !version) {
    return (
      <div className="space-y-4">
        <Progression opportuniteId={id} etapeCourante="SIGNATURE" etapesCompletes={etapesCompletes(opportunite)} />
        <Vide
          titre="Aucun devis à signer"
          texte="Préparez d'abord le devis à l'étape précédente."
          action={
            <Link href={`/opportunites/${id}/devis`} className="btn btn-principal">
              Aller au devis
            </Link>
          }
        />
      </div>
    );
  }

  const configuration = lireConfiguration(version.snapshot);
  const calcul = await calculerDevis(opportunite, configuration, version.issuedAt);
  const signature = version.signature;

  if (signature) {
    return (
      <div className="space-y-4">
        <Progression opportuniteId={id} etapeCourante="SIGNATURE" etapesCompletes={etapesCompletes(opportunite)} />

        <div className="rounded-2xl bg-menthe-600 px-5 py-6 text-center text-white shadow-lg">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-80">Devis signé</p>
          <p className="mt-1 text-2xl font-black">{quote.number}</p>
          <p className="mt-1 text-sm opacity-90">
            le {signature.signedAt.toLocaleDateString('fr-FR')} à{' '}
            {signature.signedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
          </p>
        </div>

        <Carte titre="Preuve de signature">
          <LigneInfo label="Signataire" valeur={signature.signerName} />
          <LigneInfo label="Horodatage" valeur={signature.signedAt.toLocaleString('fr-FR')} />
          <LigneInfo label="Version signée" valeur={`Version ${version.versionNumber}`} />
          <LigneInfo label="Reste à charge" valeur={formatCentsCompact(version.remainingCostCents)} />
          <LigneInfo
            label="Empreinte du document"
            valeur={<span className="font-mono text-[10px]">{signature.documentHash.slice(0, 32)}…</span>}
          />
          <p className="mt-3 text-xs text-encre-500">
            Le document signé est figé. Toute modification ultérieure crée une nouvelle version ou un avenant.
          </p>
        </Carte>

        <div className="flex flex-wrap gap-2">
          <Link href={`/api/devis/${version.id}/pdf`} target="_blank" rel="noopener" className="btn btn-secondaire">
            Ouvrir le devis signé
          </Link>
          <Link href={`/opportunites/${id}/documents`} className="btn btn-principal">
            Collecter les documents
          </Link>
        </div>

        <Carte titre="Transmettre au client">
          <EnvoiDevis
            opportuniteId={id}
            destinataire={signature.signerEmail ?? opportunite.customer.email}
            messagerieConfiguree={messagerieConfiguree()}
          />
        </Carte>

        <FormulaireDateInstallation
          opportuniteId={id}
          dateActuelle={opportunite.provisionalInstallDate}
          delaiMin={settings.installLeadDaysMin}
          delaiMax={settings.installLeadDaysMax}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Progression opportuniteId={id} etapeCourante="SIGNATURE" etapesCompletes={etapesCompletes(opportunite)} />

      <Carte titre="Récapitulatif présenté au client">
        <LigneInfo label="Devis" valeur={`${quote.number} — version ${version.versionNumber}`} />
        <LigneInfo label="Prix après remise" valeur={formatCentsCompact(version.priceAfterDiscountCents)} />
        <LigneInfo label="Aides estimées" valeur={formatCentsCompact(version.mprAmountCents + version.ceeAmountCents)} />
        <LigneInfo
          label="Reste à charge"
          valeur={<span className="text-lg font-black text-flamme-600">{formatCentsCompact(version.remainingCostCents)}</span>}
        />
        <LigneInfo label="Valable jusqu'au" valeur={version.expiresAt.toLocaleDateString('fr-FR')} />
      </Carte>

      <ControlesDevis rapport={calcul.checks} />

      {calcul.checks.canSign ? (
        <PadSignature opportuniteId={id} nomClientPropose={`${opportunite.customer.firstName} ${opportunite.customer.lastName}`} emailPropose={opportunite.customer.email} />
      ) : (
        <div className="alerte alerte-bloquant">
          La signature est bloquée tant qu'un contrôle est en échec. Corrigez les points ci-dessus.
        </div>
      )}
    </div>
  );
}
