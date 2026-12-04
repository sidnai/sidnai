/**
 * Kit partenaire : une page A4 à remettre ou afficher.
 *
 * Interdits (vérifiés par les tests sur les textes) : « gratuit », « 1 € »,
 * tout montant d'aide, tout logo ou mention d'organisme public. Groupe FOURIER
 * reste clairement identifié comme l'entreprise qui rappelle.
 */

import { Document, Image, Page, Text, View } from '@react-pdf/renderer';
import { COULEURS, styles } from './theme';

export interface DonneesKitPdf {
  logo: Buffer | null;
  qr: Buffer;
  lien: string;
  titre: string;
  sousTitre: string;
  etapes: string[];
  mentions: string[];
  /** Nom du partenaire à afficher, ou null. */
  partenaire: string | null;
  /** raison : nom affiché ; raisonSociale : paramètre COMPANY_NAME ou « à compléter ». */
  entreprise: { raison: string; raisonSociale: string; siret: string; rge: string; telephone: string | null };
}

export function KitPartenairePdf({ d }: { d: DonneesKitPdf }) {
  return (
    <Document title={`Kit partenaire - ${d.entreprise.raison}`} author={d.entreprise.raison} language="fr">
      <Page size="A4" style={{ ...styles.page, paddingTop: 40, paddingHorizontal: 48 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28 }}>
          {d.logo ? (
            <Image src={d.logo} style={{ width: 170, height: 50, objectFit: 'contain' }} />
          ) : (
            <Text style={{ ...styles.h2, marginBottom: 0 }}>{d.entreprise.raison}</Text>
          )}
          {d.partenaire && <Text style={{ fontSize: 9, color: COULEURS.gris }}>Document remis par {d.partenaire}</Text>}
        </View>

        <Text style={{ ...styles.h1, fontSize: 28, marginBottom: 10 }}>{d.titre}</Text>
        <Text style={{ fontSize: 14, color: COULEURS.encreClair, marginBottom: 28, lineHeight: 1.4 }}>{d.sousTitre}</Text>

        <View
          style={{
            flexDirection: 'row',
            gap: 24,
            alignItems: 'center',
            backgroundColor: COULEURS.fond,
            borderRadius: 12,
            padding: 20,
            marginBottom: 26,
          }}
        >
          <Image src={d.qr} style={{ width: 170, height: 170 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ ...styles.h2, fontSize: 15 }}>Scannez ce QR code avec votre téléphone</Text>
            <Text style={{ fontSize: 10, color: COULEURS.encreClair, marginBottom: 6 }}>ou saisissez ce lien :</Text>
            <Text style={{ fontSize: 12, fontFamily: 'Helvetica-Bold', color: COULEURS.encre }}>{d.lien}</Text>
          </View>
        </View>

        <Text style={{ ...styles.h2, fontSize: 14 }}>Comment ça se passe ?</Text>
        {d.etapes.map((e, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, marginBottom: 8 }}>
            <Text
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                backgroundColor: COULEURS.flamme,
                color: COULEURS.blanc,
                fontFamily: 'Helvetica-Bold',
                fontSize: 10,
                textAlign: 'center',
                paddingTop: 4,
              }}
            >
              {String(i + 1)}
            </Text>
            <Text style={{ flex: 1, fontSize: 11, lineHeight: 1.45 }}>{e}</Text>
          </View>
        ))}

        {d.mentions.length > 0 && (
          <View style={{ ...styles.carte, marginTop: 14, borderColor: COULEURS.marine, backgroundColor: COULEURS.marineClair }}>
            {d.mentions.map((m, i) => (
              <Text key={i} style={{ fontSize: 11, fontFamily: i === 0 ? 'Helvetica-Bold' : 'Helvetica', marginBottom: 3 }}>
                {m}
              </Text>
            ))}
          </View>
        )}

        <Text style={{ fontSize: 10, color: COULEURS.encreClair, marginTop: 14 }}>
          {d.partenaire
            ? `${d.partenaire} ne reçoit pas vos coordonnées. Seul ${d.entreprise.raison} vous rappelle, si vous le demandez.`
            : `Seul ${d.entreprise.raison} vous rappelle, si vous le demandez.`}
        </Text>

        <View style={{ ...styles.piedDePage, bottom: 28, left: 48, right: 48 }} fixed>
          <Text>
            Groupe FOURIER, entreprise privée · Raison sociale : {d.entreprise.raisonSociale} · SIRET : {d.entreprise.siret} · Qualification RGE : {d.entreprise.rge}
            {d.entreprise.telephone ? ` · Tél. ${d.entreprise.telephone}` : ''}
          </Text>
          <Text>
            Vos données servent uniquement à vous rappeler au sujet de votre projet. Vous pouvez retirer votre accord à
            tout moment auprès de {d.entreprise.raison}.
          </Text>
        </View>
      </Page>
    </Document>
  );
}
