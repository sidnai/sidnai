/**
 * Rapport de visite / dossier technique interne.
 * Destiné au back-office et à l'équipe technique : reprend toutes les données
 * saisies pendant le rendez-vous, sans aucune ressaisie.
 */

import { Document, Image, Page, Text, View } from '@react-pdf/renderer';
import { COULEURS, dateFr, euro, euroCourt, styles } from './theme';

export interface DonneesRapportPdf {
  reference: string;
  editeLe: string;
  entreprise: string | null;
  /** Logo de l'entreprise, ou null si non configuré. */
  logo: Buffer | null;
  client: { nom: string; telephone: string; email: string | null };
  chantier: { adresse: string; codePostal: string; ville: string };
  commercial: string;
  dateVisite: string | null;
  systeme: string | null;
  references: string[];
  options: string[];
  devis: {
    numero: string;
    version: number;
    prixApresRemiseCents: number;
    mprCents: number;
    ceeCents: number;
    resteAChargeCents: number;
    paiement: string | null;
    signeLe: string | null;
  } | null;
  profil: string | null;
  dimensionnement: { statut: string; deperditionsW: number | null; puissanceRequiseW: number | null } | null;
  electricite: {
    alimentation: string | null;
    puissanceKva: number | null;
    pdl: string | null;
    linky: string;
    serie: string | null;
  };
  existant: { chauffage: string | null; emetteurs: string | null; ecs: string | null };
  groupeExterieur: { emplacement: string | null; support: string | null; dalleACreer: string; precisions: string | null };
  contraintes: string | null;
  liaisons: string | null;
  commentaires: string | null;
  photos: Array<{ categorie: string; nombre: number }>;
  documentsRecus: string[];
  documentsManquants: string[];
  dateInstallation: string | null;
  alertes: string[];
}

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <View style={styles.carte} wrap={false}>
      <Text style={styles.h3}>{titre.toUpperCase()}</Text>
      {children}
    </View>
  );
}

function L({ label, valeur }: { label: string; valeur: string | number | null | undefined }) {
  return (
    <View style={[styles.ligne, { paddingVertical: 2 }]}>
      <Text style={{ color: COULEURS.gris, fontSize: 8.5 }}>{label}</Text>
      <Text style={{ fontSize: 8.5, fontFamily: 'Helvetica-Bold', maxWidth: '65%', textAlign: 'right' }}>
        {valeur === null || valeur === undefined || valeur === '' ? '—' : String(valeur)}
      </Text>
    </View>
  );
}

export function RapportVisitePdf({ d }: { d: DonneesRapportPdf }) {
  return (
    <Document title={`Rapport de visite ${d.reference}`} author={d.entreprise ?? 'Rapide Chauffage'}>
      <Page size="A4" style={styles.page}>
        <View style={[styles.ligne, { marginBottom: 12 }]}>
          <View>
            {d.logo && <Image src={d.logo} style={{ width: 120, height: 35, objectFit: 'contain', marginBottom: 5 }} />}
            <Text style={styles.h1}>RAPPORT DE VISITE</Text>
            <Text style={styles.petit}>Document interne — back-office et équipe technique</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.gras}>{d.reference}</Text>
            <Text style={styles.petit}>Édité le {dateFr(d.editeLe)}</Text>
          </View>
        </View>

        <Bloc titre="Client et chantier">
          <L label="Client" valeur={d.client.nom} />
          <L label="Téléphone" valeur={d.client.telephone} />
          <L label="E-mail" valeur={d.client.email} />
          <L label="Chantier" valeur={`${d.chantier.adresse}, ${d.chantier.codePostal} ${d.chantier.ville}`} />
          <L label="Commercial" valeur={d.commercial} />
          <L label="Date de visite" valeur={d.dateVisite ? dateFr(d.dateVisite) : null} />
        </Bloc>

        <Bloc titre="Projet vendu">
          <L label="Système" valeur={d.systeme} />
          {d.references.map((reference, index) => (
            <L key={index} label={`Référence ${index + 1}`} valeur={reference} />
          ))}
          {d.options.length > 0 && <L label="Options" valeur={d.options.join(', ')} />}
          {d.devis && (
            <>
              <L label="Devis" valeur={`${d.devis.numero} (v${d.devis.version})`} />
              <L label="Prix après remise" valeur={euroCourt(d.devis.prixApresRemiseCents)} />
              <L label="MaPrimeRénov' estimée" valeur={euroCourt(d.devis.mprCents)} />
              <L label="Prime CEE estimée" valeur={euroCourt(d.devis.ceeCents)} />
              <L label="Reste à charge" valeur={euroCourt(d.devis.resteAChargeCents)} />
              <L label="Mode de règlement" valeur={d.devis.paiement} />
              <L label="Signé le" valeur={d.devis.signeLe ? dateFr(d.devis.signeLe) : 'non signé'} />
            </>
          )}
          <L label="Profil du ménage" valeur={d.profil} />
        </Bloc>

        <Bloc titre="Dimensionnement">
          {d.dimensionnement ? (
            <>
              <L label="Statut" valeur={d.dimensionnement.statut.replace(/_/g, ' ')} />
              <L
                label="Déperditions"
                valeur={d.dimensionnement.deperditionsW ? `${d.dimensionnement.deperditionsW} W` : null}
              />
              <L
                label="Puissance requise"
                valeur={d.dimensionnement.puissanceRequiseW ? `${d.dimensionnement.puissanceRequiseW} W` : null}
              />
            </>
          ) : (
            <Text style={styles.petit}>Aucun dimensionnement enregistré.</Text>
          )}
        </Bloc>

        <Bloc titre="Électricité">
          <L label="Alimentation" valeur={d.electricite.alimentation} />
          <L label="Puissance souscrite" valeur={d.electricite.puissanceKva ? `${d.electricite.puissanceKva} kVA` : null} />
          <L label="PDL / PRM" valeur={d.electricite.pdl} />
          <L label="Compteur Linky" valeur={d.electricite.linky} />
          <L label="N° de série compteur" valeur={d.electricite.serie} />
        </Bloc>

        <Bloc titre="Installation existante">
          <L label="Chauffage" valeur={d.existant.chauffage} />
          <L label="Émetteurs" valeur={d.existant.emetteurs} />
          <L label="Eau chaude sanitaire" valeur={d.existant.ecs} />
        </Bloc>

        <Bloc titre="Groupe extérieur">
          <L label="Emplacement" valeur={d.groupeExterieur.emplacement} />
          <L label="Support" valeur={d.groupeExterieur.support} />
          <L label="Dalle à réaliser" valeur={d.groupeExterieur.dalleACreer} />
          <L label="Précisions" valeur={d.groupeExterieur.precisions} />
        </Bloc>

        <Bloc titre="Contraintes et commentaires">
          <L label="Accès chantier" valeur={d.contraintes} />
          <L label="Passage des liaisons" valeur={d.liaisons} />
          {d.commentaires && (
            <View style={{ marginTop: 4 }}>
              <Text style={{ color: COULEURS.gris, fontSize: 8.5 }}>Commentaires du commercial</Text>
              <Text style={{ fontSize: 8.5, marginTop: 2 }}>{d.commentaires}</Text>
            </View>
          )}
        </Bloc>

        <Bloc titre={`Photos (${d.photos.reduce((total, p) => total + p.nombre, 0)})`}>
          {d.photos.length === 0 ? (
            <Text style={styles.petit}>Aucune photo.</Text>
          ) : (
            d.photos.map((photo) => <L key={photo.categorie} label={photo.categorie} valeur={`${photo.nombre}`} />)
          )}
        </Bloc>

        <Bloc titre="Documents">
          <L label="Reçus" valeur={d.documentsRecus.length > 0 ? d.documentsRecus.join(', ') : 'aucun'} />
          <L label="Manquants" valeur={d.documentsManquants.length > 0 ? d.documentsManquants.join(', ') : 'aucun'} />
        </Bloc>

        <Bloc titre="Planning">
          <L label="Date d'installation envisagée" valeur={d.dateInstallation ? dateFr(d.dateInstallation) : null} />
          <Text style={[styles.petit, { marginTop: 3 }]}>
            Date PRÉVISIONNELLE, sous réserve du traitement administratif du dossier et de la validation technique.
          </Text>
        </Bloc>

        {d.alertes.length > 0 && (
          <View style={[styles.carte, { backgroundColor: COULEURS.ambreClair, borderColor: COULEURS.ambre }]}>
            <Text style={[styles.h3, { color: COULEURS.ambre }]}>ALERTES</Text>
            {d.alertes.map((alerte, index) => (
              <Text key={index} style={{ fontSize: 8, color: COULEURS.ambre }}>
                • {alerte}
              </Text>
            ))}
          </View>
        )}

        <Text
          style={styles.piedDePage}
          render={({ pageNumber, totalPages }) =>
            `Rapport de visite ${d.reference} · Document interne · Page ${pageNumber}/${totalPages}`
          }
          fixed
        />
      </Page>
    </Document>
  );
}
