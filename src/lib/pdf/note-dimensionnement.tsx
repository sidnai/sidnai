/**
 * Note de dimensionnement PAC Air/Eau.
 *
 * Contenu conforme au cahier des charges §9.4. La fiche CEE BAR-TH-171 impose
 * au professionnel de rédiger cette note ; le CRM la calcule et la met en
 * forme, mais la version opposable doit être DATÉE ET VALIDÉE par un
 * professionnel habilité. Le CRM n'est jamais le signataire technique.
 */

import { Document, Image, Page, Text, View } from '@react-pdf/renderer';
import { COULEURS, dateFr, nombreFr, puissanceFr, styles } from './theme';

export interface DonneesNotePdf {
  reference: string;
  editeeLe: string;
  /** Logo de l'entreprise, ou null si non configuré. */
  logo: Buffer | null;
  entreprise: {
    name: string | null;
    address: string | null;
    siret: string | null;
    rgeLabel: string | null;
  };
  beneficiaire: { nom: string; adresse: string; codePostal: string; ville: string };
  chantier: { adresse: string; codePostal: string; ville: string };
  surfaceChauffeeM2: number | null;
  typeLogement: string | null;
  anneeConstruction: number | null;
  isolation: string | null;
  chauffageExistant: string | null;
  emetteurs: string | null;
  alimentation: string | null;
  consigneC: number | null;
  baseTempC: number | null;
  baseTempSource: string | null;
  baseTempValidee: boolean;
  departC: number | null;
  methode: string;
  coefficient: number | null;
  coefficientValide: boolean;
  volumeM3: number | null;
  hauteurM: number | null;
  deltaTK: number | null;
  deperditionsW: number | null;
  margeBps: number;
  puissanceRequiseW: number | null;
  /** Point de performance constructeur retenu (35 ou 55 °C). */
  pointComparaisonC: number | null;
  pointJustification: string | null;
  machine: {
    marque: string;
    gamme: string;
    modele: string;
    reference: string;
    alimentation: string | null;
    /** Puissances disponibles aux deux points publiés, en watts. */
    puissanceW35: number | null;
    copW35: number | null;
    puissanceW55: number | null;
    copW55: number | null;
    fluide: string | null;
    departMaxC: number;
    couvertureBps: number | null;
  } | null;
  etasMention: string;
  statut: string;
  alertes: string[];
  valideur: { nom: string; qualification: string | null; date: string } | null;
}

function Ligne({ label, valeur }: { label: string; valeur: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 16,
        paddingVertical: 4,
        borderBottomWidth: 1,
        borderBottomColor: COULEURS.grisTresClair,
      }}
    >
      <Text style={{ color: COULEURS.gris, flex: 1 }}>{label}</Text>
      <Text style={[styles.gras, { flex: 1, textAlign: 'right' }]}>{valeur}</Text>
    </View>
  );
}

const ou = (valeur: string | number | null | undefined, suffixe = '') =>
  valeur === null || valeur === undefined || valeur === '' ? 'non renseigné' : `${valeur}${suffixe}`;

export function NoteDimensionnementPdf({ d }: { d: DonneesNotePdf }) {
  const conforme = d.statut === 'CONFORME';

  return (
    <Document title={`Note de dimensionnement ${d.reference}`} author={d.entreprise.name ?? 'Rapide Chauffage'}>
      <Page size="A4" style={styles.page}>
        <View style={[styles.ligne, { marginBottom: 14 }]}>
          <View>
            {d.logo && <Image src={d.logo} style={{ width: 130, height: 38, objectFit: 'contain', marginBottom: 6 }} />}
            <Text style={styles.h1}>NOTE DE DIMENSIONNEMENT</Text>
            <Text style={styles.petit}>Pompe à chaleur air/eau — dossier {d.reference}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.gras}>{d.entreprise.name ?? ''}</Text>
            {d.entreprise.address && <Text style={styles.petit}>{d.entreprise.address}</Text>}
            {d.entreprise.siret && <Text style={styles.petit}>SIRET {d.entreprise.siret}</Text>}
            <Text style={styles.petit}>
              Qualification RGE : {d.entreprise.rgeLabel ?? 'PARAMÉTRAGE / VALIDATION REQUIS'}
            </Text>
            <Text style={styles.petit}>Éditée le {dateFr(d.editeeLe)}</Text>
          </View>
        </View>

        <View
          style={[
            styles.carte,
            {
              backgroundColor: conforme ? COULEURS.mentheClair : COULEURS.ambreClair,
              borderColor: conforme ? COULEURS.menthe : COULEURS.ambre,
            },
          ]}
        >
          <Text style={{ fontFamily: 'Helvetica-Bold', color: conforme ? COULEURS.menthe : COULEURS.ambre }}>
            {conforme
              ? 'CONCLUSION : la référence retenue couvre le besoin calculé.'
              : d.statut === 'PARAMETRAGE_REQUIS'
                ? 'PARAMÉTRAGE / VALIDATION REQUIS — le calcul ne peut pas être établi en l’état.'
                : 'VALIDATION TECHNIQUE REQUISE — la conclusion doit être confirmée par le professionnel habilité.'}
          </Text>
        </View>

        <Text style={styles.h2}>BÉNÉFICIAIRE ET CHANTIER</Text>
        <View style={styles.carte}>
          <Ligne label="Bénéficiaire" valeur={d.beneficiaire.nom} />
          <Ligne
            label="Adresse du bénéficiaire"
            valeur={`${d.beneficiaire.adresse}, ${d.beneficiaire.codePostal} ${d.beneficiaire.ville}`}
          />
          <Ligne
            label="Adresse du chantier"
            valeur={`${d.chantier.adresse}, ${d.chantier.codePostal} ${d.chantier.ville}`}
          />
        </View>

        <Text style={styles.h2}>DONNÉES DU LOGEMENT ET HYPOTHÈSES</Text>
        <View style={styles.carte}>
          <Ligne label="Surface chauffée par la PAC" valeur={ou(d.surfaceChauffeeM2, ' m²')} />
          <Ligne
            label="Hauteur sous plafond"
            valeur={d.hauteurM === null ? 'non renseignée' : `${nombreFr(d.hauteurM, 2)} m`}
          />
          <Ligne label="Volume chauffé" valeur={ou(d.volumeM3, ' m³')} />
          <Ligne label="Type de logement" valeur={ou(d.typeLogement)} />
          <Ligne label="Année de construction" valeur={ou(d.anneeConstruction)} />
          <Ligne label="Niveau d'isolation" valeur={ou(d.isolation)} />
          <Ligne label="Chauffage existant" valeur={ou(d.chauffageExistant)} />
          <Ligne label="Type d'émetteurs" valeur={ou(d.emetteurs)} />
          <Ligne label="Alimentation électrique" valeur={ou(d.alimentation)} />
          <Ligne label="Température intérieure de consigne" valeur={ou(d.consigneC, ' °C')} />
          <Ligne
            label="Température extérieure de base (Tbase)"
            valeur={d.baseTempC === null ? 'non renseignée' : `${nombreFr(d.baseTempC, 1)} °C`}
          />
          <Ligne
            label="Source de la Tbase"
            valeur={`${d.baseTempSource ?? 'non renseignée'}${d.baseTempValidee ? ' (validée)' : ' — NON VALIDÉE'}`}
          />
          <Ligne label="Écart de température retenu" valeur={ou(d.deltaTK, ' K')} />
          <Ligne
            label="Coefficient de déperdition"
            valeur={
              d.coefficient === null
                ? 'non renseigné — PARAMÉTRAGE REQUIS'
                : `${nombreFr(d.coefficient, 2)} W/(m³·K)${d.coefficientValide ? ' (validé)' : ' — non validé'}`
            }
          />
          <Ligne label="Température de départ du réseau" valeur={ou(d.departC, ' °C')} />
        </View>

        <Text style={styles.h2}>MÉTHODE DE CALCUL</Text>
        <View style={styles.carte}>
          <Text style={{ fontSize: 8.5 }}>{d.methode}</Text>
          {d.pointJustification && (
            <Text style={[styles.petit, { marginTop: 4 }]}>{d.pointJustification}</Text>
          )}
        </View>

        <Text style={styles.h2}>RÉSULTATS</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          <View style={[styles.carte, { flex: 1, marginBottom: 0, alignItems: 'center', backgroundColor: COULEURS.fond }]}>
            <Text style={[styles.petit, { lineHeight: 1.4 }]}>DÉPERDITIONS</Text>
            <Text style={{ fontSize: 20, fontFamily: 'Helvetica-Bold', lineHeight: 1.35 }}>
              {d.deperditionsW === null ? 'non renseigné' : puissanceFr(d.deperditionsW).w}
            </Text>
            <Text style={[styles.petit, { lineHeight: 1.4 }]}>
              {d.deperditionsW === null ? ' ' : puissanceFr(d.deperditionsW).kw}
            </Text>
          </View>
          <View style={[styles.carte, { flex: 1, marginBottom: 0, alignItems: 'center', backgroundColor: COULEURS.fond }]}>
            <Text style={[styles.petit, { lineHeight: 1.4 }]}>BESOIN THERMIQUE</Text>
            <Text style={{ fontSize: 20, fontFamily: 'Helvetica-Bold', lineHeight: 1.35 }}>
              {d.puissanceRequiseW === null ? 'non renseigné' : puissanceFr(d.puissanceRequiseW).w}
            </Text>
            <Text style={[styles.petit, { lineHeight: 1.4 }]}>
              {d.puissanceRequiseW === null ? ' ' : puissanceFr(d.puissanceRequiseW).kw}
            </Text>
          </View>
        </View>
        {d.margeBps > 0 && (
          <Text style={[styles.petit, { marginBottom: 8 }]}>
            Marge de sécurité retenue : {(d.margeBps / 100).toFixed(0)} %.
          </Text>
        )}

        <Text style={styles.h2}>MATÉRIEL RETENU</Text>
        <View style={styles.carte}>
          {d.machine ? (
            <>
              <Ligne label="Marque" valeur={d.machine.marque} />
              <Ligne label="Gamme" valeur={d.machine.gamme} />
              <Ligne label="Modèle" valeur={d.machine.modele} />
              <Ligne label="Référence exacte" valeur={d.machine.reference} />
              <Ligne label="Alimentation" valeur={ou(d.machine.alimentation)} />
              <Ligne
                label="Puissance disponible A-7/W35"
                valeur={
                  d.machine.puissanceW35 === null
                    ? 'non documentée'
                    : `${nombreFr(d.machine.puissanceW35 / 1000, 2)} kW${d.machine.copW35 ? ` · COP ${nombreFr(d.machine.copW35 / 100, 2)}` : ''}`
                }
              />
              <Ligne
                label="Puissance disponible A-7/W55"
                valeur={
                  d.machine.puissanceW55 === null
                    ? 'non documentée'
                    : `${nombreFr(d.machine.puissanceW55 / 1000, 2)} kW${d.machine.copW55 ? ` · COP ${nombreFr(d.machine.copW55 / 100, 2)}` : ''}`
                }
              />
              <Ligne
                label="Point retenu pour la comparaison"
                valeur={d.pointComparaisonC === null ? 'non déterminé' : `A-7/W${d.pointComparaisonC}`}
              />
              <Ligne
                label="Couverture du besoin"
                valeur={d.machine.couvertureBps === null ? 'non calculée' : `${nombreFr(d.machine.couvertureBps / 100, 0)} %`}
              />
              <Ligne label="Température maximale de départ" valeur={`${d.machine.departMaxC} °C`} />
              <Ligne label="Fluide frigorigène" valeur={ou(d.machine.fluide)} />
            </>
          ) : (
            <Text style={{ color: COULEURS.ambre, fontFamily: 'Helvetica-Bold' }}>
              Aucune référence n'est retenue : VALIDATION TECHNIQUE REQUISE. Aucune machine n'est imposée par l'outil.
            </Text>
          )}
          <Text style={[styles.petit, { marginTop: 4 }]}>{d.etasMention}</Text>
        </View>

        {d.alertes.length > 0 && (
          <>
            <Text style={styles.h2}>POINTS DE VIGILANCE</Text>
            <View style={[styles.carte, { backgroundColor: COULEURS.ambreClair, borderColor: COULEURS.ambre }]}>
              {d.alertes.map((alerte, index) => (
                <Text key={index} style={{ fontSize: 8, color: COULEURS.ambre }}>
                  • {alerte}
                </Text>
              ))}
            </View>
          </>
        )}

        <Text style={styles.h2}>VALIDATION PAR LE PROFESSIONNEL</Text>
        <View style={[styles.carte, { height: 90 }]}>
          {d.valideur ? (
            <>
              <Ligne label="Validée par" valeur={d.valideur.nom} />
              <Ligne label="Qualification" valeur={ou(d.valideur.qualification)} />
              <Ligne label="Date de validation" valeur={dateFr(d.valideur.date)} />
            </>
          ) : (
            <Text style={styles.petit}>
              Cette note doit être datée, validée et signée par le professionnel habilité avant d'être remise au
              bénéficiaire au titre de la fiche BAR-TH-171. Nom, qualification, date et signature :
            </Text>
          )}
        </View>

        <Text
          style={styles.piedDePage}
          render={({ pageNumber, totalPages }) =>
            `Note de dimensionnement ${d.reference} · Page ${pageNumber}/${totalPages} · Document établi par ${d.entreprise.name ?? ''}`
          }
          fixed
        />
      </Page>
    </Document>
  );
}
