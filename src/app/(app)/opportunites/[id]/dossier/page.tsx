import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite, devisCourant } from '@/lib/server/opportunites';
import { getCrmSettings } from '@/lib/server/settings';
import { prisma } from '@/lib/db';
import { OngletsApresVente } from '@/components/onglets-apres-vente';
import { GestionStatut } from '@/components/gestion-statut';
import { Carte, LigneInfo } from '@/components/ui';
import { formatCentsCompact } from '@/lib/money';
import { PROFILE_META } from '@/lib/engines/aids';
import { CATEGORIES_PHOTO, CATEGORIES_DOCUMENT, DOCUMENTS_ATTENDUS } from '@/lib/categories';

const LIBELLES: Record<string, Record<string, string>> = {
  support: {
    DALLE_EXISTANTE: 'Dalle existante',
    DALLE_A_CREER: 'Dalle à créer',
    EQUERRES_MURALES: 'Équerres murales',
    SUPPORTS_AU_SOL: 'Supports au sol',
    AUTRE: 'Autre',
  },
  chauffage: {
    CHAUDIERE_FIOUL: 'Chaudière fioul',
    CHAUDIERE_GAZ: 'Chaudière gaz',
    CHAUDIERE_GPL: 'Chaudière GPL / propane',
    CHAUDIERE_CHARBON: 'Chaudière charbon',
    CHAUDIERE_BOIS: 'Chaudière bois',
    ELECTRIQUE: 'Électrique',
    POMPE_A_CHALEUR: 'Pompe à chaleur',
    AUTRE: 'Autre',
    AUCUN: 'Aucun',
  },
  paiement: { VIREMENT: 'Virement', CHEQUE: 'Chèque', ESPECES: 'Espèces' },
  documents: {
    MANQUANT: 'Manquant',
    RECU: 'Reçu',
    A_VERIFIER: 'À vérifier',
    VALIDE: 'Validé',
    REJETE: 'Rejeté',
  },
};

const CATEGORIES_ATTENDUES = CATEGORIES_DOCUMENT.filter((c) => DOCUMENTS_ATTENDUS.includes(c.valeur));

/**
 * Rapport de visite / dossier technique.
 * Exploitable immédiatement par l'administration et les techniciens : il
 * rassemble tout ce qui a été saisi, sans aucune ressaisie.
 */
export default async function PageDossier({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const settings = await getCrmSettings();
  const historique = await prisma.opportunityStatusHistory.findMany({
    where: { opportunityId: id },
    orderBy: { createdAt: 'desc' },
    take: 20,
  });
  const { quote, version } = devisCourant(opportunite);
  const sizing = opportunite.sizings[0] ?? null;
  const aide = opportunite.aidCalculations[0] ?? null;
  const visite = opportunite.visit;
  const electrique = opportunite.property.electrical;

  const snapshot = (version?.snapshot ?? {}) as { produits?: Array<{ commercialRef: string; heatingPowerW: number | null }> };
  const profil = aide ? PROFILE_META[aide.profile] : null;

  const photosParCategorie = CATEGORIES_PHOTO.map((categorie) => ({
    libelle: categorie.libelle,
    photos: (visite?.photos ?? []).filter((p) => p.category === categorie.valeur),
  })).filter((g) => g.photos.length > 0);

  const alertes: string[] = [];
  if (sizing && sizing.status !== 'CONFORME') {
    alertes.push('VALIDATION TECHNIQUE REQUISE sur le dimensionnement — référence à confirmer avant installation.');
  }
  if (!electrique?.pdlPrm) alertes.push('PDL / PRM non renseigné.');
  if (visite?.outdoorUnitSupport === 'DALLE_A_CREER') alertes.push('Dalle à créer pour le groupe extérieur.');
  if (!settings.company.rgeLabel) alertes.push("Qualification RGE de l'entreprise non renseignée (paramétrage).");
  const manquants = CATEGORIES_ATTENDUES.filter(
    (c) => !opportunite.documents.some((d) => d.category === c.valeur),
  );

  return (
    <div className="space-y-4">
      <OngletsApresVente opportuniteId={id} actif="dossier" />

      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-encre-900">Dossier technique</h1>
        <Link href={`/api/dossier/${id}/pdf`} target="_blank" rel="noopener" className="btn btn-secondaire text-sm sans-impression">
          Exporter en PDF
        </Link>
      </div>

      <GestionStatut
        opportuniteId={id}
        statutActuel={opportunite.status}
        historique={historique.map((h) => ({
          id: h.id,
          toStatus: h.toStatus,
          createdAt: h.createdAt.toISOString(),
          comment: h.comment,
        }))}
      />

      <Carte titre="Client et chantier">
        <LigneInfo label="Client" valeur={`${opportunite.customer.firstName} ${opportunite.customer.lastName}`} />
        <LigneInfo label="Téléphone" valeur={opportunite.customer.phone} />
        <LigneInfo label="E-mail" valeur={opportunite.customer.email} />
        <LigneInfo
          label="Adresse du chantier"
          valeur={`${opportunite.property.addressLine1}, ${opportunite.property.postalCode} ${opportunite.property.city}`}
        />
        <LigneInfo label="Commercial" valeur={`${opportunite.owner.firstName} ${opportunite.owner.lastName}`} />
        <LigneInfo label="Date de visite" valeur={visite?.visitedAt.toLocaleDateString('fr-FR')} />
        <LigneInfo label="Référence dossier" valeur={opportunite.reference} />
      </Carte>

      <Carte titre="Projet vendu">
        <LigneInfo
          label="Système"
          valeur={opportunite.systemType === 'AIR_EAU' ? 'PAC Air/Eau' : opportunite.systemType === 'AIR_AIR' ? 'PAC Air/Air' : null}
        />
        {(snapshot.produits ?? []).map((produit, index) => (
          <LigneInfo
            key={index}
            label={`Référence ${index + 1}`}
            valeur={`${produit.commercialRef}${produit.heatingPowerW ? ` — ${produit.heatingPowerW / 1000} kW` : ''}`}
          />
        ))}
        {version && (
          <>
            <LigneInfo label="Devis" valeur={`${quote?.number} (version ${version.versionNumber})`} />
            <LigneInfo label="Prix après remise" valeur={formatCentsCompact(version.priceAfterDiscountCents)} />
            <LigneInfo label="MaPrimeRénov' estimée" valeur={formatCentsCompact(version.mprAmountCents)} />
            <LigneInfo label="Prime CEE estimée" valeur={formatCentsCompact(version.ceeAmountCents)} />
            <LigneInfo
              label="Reste à charge"
              valeur={<span className="text-base font-black text-flamme-600">{formatCentsCompact(version.remainingCostCents)}</span>}
            />
            <LigneInfo
              label="Mode de règlement"
              valeur={version.paymentMethod ? LIBELLES.paiement![version.paymentMethod] : null}
            />
          </>
        )}
        {profil && <LigneInfo label="Profil du ménage" valeur={`${profil.shortLabel} — ${profil.label}`} />}
      </Carte>

      <Carte titre="Dimensionnement">
        {sizing ? (
          <>
            <LigneInfo label="Statut" valeur={sizing.status.replace(/_/g, ' ')} />
            <LigneInfo label="Déperditions" valeur={sizing.heatLossW ? `${sizing.heatLossW} W` : null} />
            <LigneInfo label="Puissance requise" valeur={sizing.requiredPowerW ? `${sizing.requiredPowerW} W` : null} />
            {sizing.results.map((resultat) => (
              <LigneInfo
                key={resultat.id}
                label={resultat.roomName ?? 'Référence proposée'}
                valeur={resultat.proposedRef}
              />
            ))}
          </>
        ) : (
          <p className="text-sm text-encre-500">Aucun dimensionnement enregistré.</p>
        )}
      </Carte>

      <Carte titre="Installation électrique">
        <LigneInfo
          label="Alimentation"
          valeur={electrique?.powerSupply === 'TRIPHASE' ? 'Triphasé' : electrique?.powerSupply === 'MONOPHASE' ? 'Monophasé' : null}
        />
        <LigneInfo label="Puissance souscrite" valeur={electrique?.subscribedPowerKva ? `${electrique.subscribedPowerKva} kVA` : null} />
        <LigneInfo label="PDL / PRM" valeur={electrique?.pdlPrm} />
        <LigneInfo label="Compteur Linky" valeur={electrique?.linkyMeter === null || electrique?.linkyMeter === undefined ? null : electrique.linkyMeter ? 'Oui' : 'Non'} />
        <LigneInfo label="N° de série compteur" valeur={electrique?.meterSerialNumber} />
        <LigneInfo label="Observations tableau" valeur={electrique?.panelObservations} />
      </Carte>

      <Carte titre="Installation existante et chantier">
        <LigneInfo
          label="Chauffage existant"
          valeur={opportunite.property.existingHeating ? LIBELLES.chauffage![opportunite.property.existingHeating] : null}
        />
        <LigneInfo label="Émetteurs" valeur={opportunite.property.emitterType?.replace(/_/g, ' ').toLowerCase()} />
        <LigneInfo label="Surface chauffée" valeur={opportunite.property.heatedAreaM2 ? `${opportunite.property.heatedAreaM2} m²` : null} />
        <LigneInfo label="Emplacement groupe extérieur" valeur={visite?.outdoorUnitLocation} />
        <LigneInfo
          label="Support du groupe"
          valeur={visite?.outdoorUnitSupport ? LIBELLES.support![visite.outdoorUnitSupport] : null}
        />
        <LigneInfo label="Dalle à réaliser" valeur={visite?.outdoorUnitSupport === 'DALLE_A_CREER' ? 'Oui' : 'Non'} />
        <LigneInfo label="Précisions support" valeur={visite?.outdoorUnitSupportNote} />
        <LigneInfo label="Contraintes d'accès" valeur={visite?.accessConstraints} />
        <LigneInfo label="Passage des liaisons" valeur={visite?.pipeRoutingNotes} />
        <LigneInfo label="Commentaires du commercial" valeur={visite?.comments} />
      </Carte>

      <Carte titre={`Photos (${visite?.photos.length ?? 0})`}>
        {photosParCategorie.length === 0 ? (
          <p className="text-sm text-encre-500">Aucune photo.</p>
        ) : (
          <div className="space-y-4">
            {photosParCategorie.map((groupe) => (
              <div key={groupe.libelle}>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-encre-500">{groupe.libelle}</p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {groupe.photos.map((photo) => (
                    <a key={photo.id} href={`/api/fichiers/photo/${photo.id}`} target="_blank" rel="noopener">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/fichiers/photo/${photo.id}`}
                        alt={photo.caption ?? groupe.libelle}
                        className="h-24 w-full rounded-lg border border-encre-100 bg-encre-50 object-cover"
                        loading="lazy"
                      />
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Carte>

      <Carte titre="Documents">
        {CATEGORIES_ATTENDUES.map((categorie) => {
          const pieces = opportunite.documents.filter((d) => d.category === categorie.valeur);
          return (
            <LigneInfo
              key={categorie.valeur}
              label={categorie.libelle}
              valeur={
                pieces.length === 0 ? (
                  <span className="badge badge-danger">Manquant</span>
                ) : (
                  <span className="badge badge-succes">
                    {LIBELLES.documents![pieces[0]!.status] ?? pieces[0]!.status}
                  </span>
                )
              }
            />
          );
        })}
        {manquants.length > 0 && (
          <p className="mt-2 text-xs text-ambre-700">
            Pièces manquantes : {manquants.map((c) => c.libelle).join(', ')}.
          </p>
        )}
      </Carte>

      <Carte titre="Planning">
        <LigneInfo
          label="Date d'installation envisagée"
          valeur={opportunite.provisionalInstallDate?.toLocaleDateString('fr-FR')}
        />
        <p className="mt-2 text-xs text-encre-500">
          Date PRÉVISIONNELLE, sous réserve du traitement administratif et de la validation technique. Elle n'est pas
          garantie tant que ces conditions ne sont pas remplies.
        </p>
      </Carte>

      {opportunite.tasks.length > 0 && (
        <Carte titre="Tâches ouvertes">
          <ul className="space-y-2">
            {opportunite.tasks.map((tache) => (
              <li key={tache.id} className="flex items-start justify-between gap-3 border-b border-encre-100 pb-2 last:border-0">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-encre-900">{tache.title}</p>
                  {tache.description && <p className="text-xs text-encre-500">{tache.description}</p>}
                </div>
                <span className={`badge shrink-0 ${tache.status === 'TERMINEE' ? 'badge-succes' : 'badge-alerte'}`}>
                  {tache.assigneeRole === 'TECHNIQUE' ? 'Technique' : 'Back-office'}
                </span>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      {alertes.length > 0 && (
        <Carte titre="Alertes">
          <ul className="space-y-1.5">
            {alertes.map((alerte) => (
              <li key={alerte} className="flex gap-2 text-sm text-ambre-700">
                <span aria-hidden>•</span>
                <span>{alerte}</span>
              </li>
            ))}
          </ul>
        </Carte>
      )}
    </div>
  );
}
