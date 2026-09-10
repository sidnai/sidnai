/**
 * PDF du devis.
 *
 * TOUT provient du SNAPSHOT de la version de devis : prix, aides, références,
 * textes, conditions. Aucun barème courant n'est relu, ce qui garantit qu'un
 * devis régénéré dans un an reste rigoureusement identique.
 *
 * Page 1 = commerciale. Le reste à charge est l'information financière la
 * plus visible de la page.
 */

import { Document, Image, Page, Text, View } from '@react-pdf/renderer';
import { COULEURS, dateFr, euro, euroCourt, styles } from './theme';
import { AIDS_DISCLAIMER } from '@/lib/engines/aids';

export interface DonneesDevisPdf {
  numero: string;
  versionNumber: number;
  emisLe: string;
  expireLe: string;
  remiseExpireLe: string | null;
  entreprise: {
    name: string | null;
    address: string | null;
    siret: string | null;
    phone: string | null;
    email: string | null;
    rgeLabel: string | null;
    insurance: string | null;
  };
  /** Logo de l'entreprise, chargé depuis le disque au moment du rendu. */
  logo: Buffer | null;
  client: {
    civilite: string;
    nom: string;
    adresse: string;
    codePostal: string;
    ville: string;
    telephone: string;
    email: string | null;
  };
  chantier: { adresse: string; codePostal: string; ville: string; pdl: string | null };
  systeme: 'AIR_EAU' | 'AIR_AIR';
  produits: Array<{
    brand: string;
    range: string;
    model: string;
    commercialRef: string;
    articleCode: string | null;
    heatingPowerW: number | null;
    powerSupply: string | null;
    refrigerant: string | null;
  }>;
  benefices: string[];
  lignes: Array<{
    kind: string;
    label: string;
    description: string | null;
    reference: string | null;
    quantity: number;
    totalCents: number;
    includedInBase: boolean;
  }>;
  financier: {
    catalogPriceCents: number;
    discountLabel: string | null;
    discountAmountCents: number;
    priceAfterDiscountCents: number;
    mprAmountCents: number;
    ceeAmountCents: number;
    remainingCostCents: number;
  };
  profil: string | null;
  paiement: { mode: string | null; note: string | null; plafondEspecesCents: number };
  textes: {
    mentionAides: string | null;
    mentionBonus: string | null;
    garantie: string | null;
    cgv: string | null;
    mentionsLegales: string | null;
    dateInstallation: string | null;
  };
  dimensionnement: {
    status: string | null;
    heatLossW: number | null;
    requiredPowerW: number | null;
  } | null;
  tvaMention: string;
  alertes: string[];
}

const LIBELLE_PAIEMENT: Record<string, string> = {
  VIREMENT: 'Virement bancaire',
  CHEQUE: 'Chèque',
  ESPECES: 'Espèces',
};

function PiedDePage({ d }: { d: DonneesDevisPdf }) {
  return (
    <Text
      style={styles.piedDePage}
      render={({ pageNumber, totalPages }) =>
        `${d.entreprise.name ?? ''}${d.entreprise.siret ? ` — SIRET ${d.entreprise.siret}` : ''}  ·  Devis ${d.numero} (version ${d.versionNumber})  ·  Page ${pageNumber}/${totalPages}`
      }
      fixed
    />
  );
}

function LigneFinanciere({
  libelle,
  montant,
  negatif,
  fort,
  couleur,
}: {
  libelle: string;
  montant: number;
  negatif?: boolean;
  fort?: boolean;
  couleur?: string;
}) {
  return (
    <View style={[styles.ligne, { paddingVertical: 4 }]}>
      <Text style={{ fontSize: fort ? 11 : 9.5, fontFamily: fort ? 'Helvetica-Bold' : 'Helvetica', color: couleur ?? COULEURS.encre }}>
        {libelle}
      </Text>
      <Text style={{ fontSize: fort ? 12 : 10, fontFamily: 'Helvetica-Bold', color: couleur ?? COULEURS.encre }}>
        {negatif ? '- ' : ''}
        {euroCourt(montant)}
      </Text>
    </View>
  );
}

export function DevisPdf({ d }: { d: DonneesDevisPdf }) {
  const produitPrincipal = d.produits[0] ?? null;
  const aidesTotal = d.financier.mprAmountCents + d.financier.ceeAmountCents;

  return (
    <Document
      title={`Devis ${d.numero}`}
      author={d.entreprise.name ?? 'Rapide Chauffage'}
      subject={`Devis ${d.systeme === 'AIR_EAU' ? 'pompe à chaleur Air/Eau' : 'pompe à chaleur Air/Air'}`}
    >
      {/* ================== PAGE 1 — IMPACT COMMERCIAL ================== */}
      <Page size="A4" style={styles.page}>
        <View style={[styles.ligne, { marginBottom: 16, alignItems: 'flex-start' }]}>
          <View>
            {d.logo ? (
              <Image src={d.logo} style={{ width: 150, height: 44, objectFit: 'contain' }} />
            ) : (
              <View
                style={{
                  backgroundColor: COULEURS.flamme,
                  borderRadius: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  alignSelf: 'flex-start',
                }}
              >
                <Text style={{ color: COULEURS.blanc, fontSize: 14, fontFamily: 'Helvetica-Bold' }}>
                  {d.entreprise.name ?? 'RAPIDE CHAUFFAGE'}
                </Text>
              </View>
            )}
            {d.entreprise.address && <Text style={[styles.petit, { marginTop: 4 }]}>{d.entreprise.address}</Text>}
            {(d.entreprise.phone || d.entreprise.email) && (
              <Text style={styles.petit}>
                {[d.entreprise.phone, d.entreprise.email].filter(Boolean).join(' · ')}
              </Text>
            )}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.h1, { lineHeight: 1.2 }]}>DEVIS</Text>
            <Text style={[styles.gras, { fontSize: 11, lineHeight: 1.3 }]}>{d.numero}</Text>
            <Text style={styles.petit}>Version {d.versionNumber}</Text>
            <Text style={styles.petit}>Émis le {dateFr(d.emisLe)}</Text>
            <Text style={[styles.petit, { fontFamily: 'Helvetica-Bold', color: COULEURS.flamme }]}>
              Valable jusqu'au {dateFr(d.expireLe)}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
          <View style={[styles.carte, { flex: 1, marginBottom: 0 }]}>
            <Text style={styles.h3}>CLIENT</Text>
            <Text style={styles.gras}>
              {d.client.civilite} {d.client.nom}
            </Text>
            <Text>{d.client.adresse}</Text>
            <Text>
              {d.client.codePostal} {d.client.ville}
            </Text>
            <Text style={styles.petit}>
              {[d.client.telephone, d.client.email].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <View style={[styles.carte, { flex: 1, marginBottom: 0 }]}>
            <Text style={styles.h3}>ADRESSE DU CHANTIER</Text>
            <Text>{d.chantier.adresse}</Text>
            <Text>
              {d.chantier.codePostal} {d.chantier.ville}
            </Text>
            {d.chantier.pdl && <Text style={styles.petit}>PDL / PRM : {d.chantier.pdl}</Text>}
          </View>
        </View>

        {/* ------------------ La solution recommandée ------------------ */}
        <Text style={[styles.h2, { fontSize: 12, marginBottom: 6 }]}>
          LA SOLUTION RECOMMANDÉE POUR VOTRE LOGEMENT
        </Text>

        {produitPrincipal ? (
          <View style={[styles.carte, { flexDirection: 'row', gap: 12, backgroundColor: COULEURS.fond }]}>
            {/* Emplacement de la photo produit : renseignée au catalogue. */}
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 6,
                backgroundColor: COULEURS.blanc,
                borderWidth: 1,
                borderColor: COULEURS.grisTresClair,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 7, color: COULEURS.gris, textAlign: 'center' }}>Photo{'\n'}produit</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 8, color: COULEURS.gris, fontFamily: 'Helvetica-Bold' }}>
                {produitPrincipal.brand.toUpperCase()} · {produitPrincipal.range.toUpperCase()}
              </Text>
              <Text style={{ fontSize: 14, fontFamily: 'Helvetica-Bold', marginTop: 2 }}>
                {produitPrincipal.model}
              </Text>
              <Text style={[styles.petit, { marginTop: 2 }]}>
                Référence {produitPrincipal.commercialRef}
                {produitPrincipal.articleCode ? ` · Code article ${produitPrincipal.articleCode}` : ''}
              </Text>
              <Text style={[styles.petit]}>
                {[
                  produitPrincipal.heatingPowerW ? `Puissance ${produitPrincipal.heatingPowerW / 1000} kW` : null,
                  produitPrincipal.powerSupply === 'TRIPHASE'
                    ? 'Triphasé 400 V'
                    : produitPrincipal.powerSupply === 'MONOPHASE'
                      ? 'Monophasé 230 V'
                      : null,
                  produitPrincipal.refrigerant ? `Fluide ${produitPrincipal.refrigerant}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {d.benefices.slice(0, 4).map((benefice, index) => (
                <Text key={index} style={{ fontSize: 8.5, marginTop: 2 }}>
                  • {benefice}
                </Text>
              ))}
            </View>
          </View>
        ) : (
          <View style={[styles.carte, { backgroundColor: COULEURS.ambreClair }]}>
            <Text style={{ color: COULEURS.ambre, fontFamily: 'Helvetica-Bold' }}>
              Aucune référence sélectionnée — PARAMÉTRAGE / VALIDATION REQUIS.
            </Text>
          </View>
        )}

        {/* ---------------------- Bloc financier ---------------------- */}
        <View
          style={{
            backgroundColor: COULEURS.encre,
            borderRadius: 10,
            padding: 14,
            marginTop: 4,
          }}
        >
          <Text style={{ color: COULEURS.blanc, fontSize: 8, fontFamily: 'Helvetica-Bold', letterSpacing: 1.2 }}>
            VOTRE PROJET
          </Text>

          <View style={{ marginTop: 8 }}>
            <LigneFinanciere libelle="Prix catalogue" montant={d.financier.catalogPriceCents} couleur={COULEURS.blanc} />
            {d.financier.discountAmountCents > 0 && (
              <LigneFinanciere
                libelle={d.financier.discountLabel ?? 'Remise commerciale'}
                montant={d.financier.discountAmountCents}
                negatif
                couleur="#4ade80"
              />
            )}
            <View style={{ height: 1, backgroundColor: '#ffffff22', marginVertical: 4 }} />
            <LigneFinanciere
              libelle="Prix après remise"
              montant={d.financier.priceAfterDiscountCents}
              fort
              couleur={COULEURS.blanc}
            />
            <LigneFinanciere
              libelle="MaPrimeRénov' estimée"
              montant={d.financier.mprAmountCents}
              negatif
              couleur="#4ade80"
            />
            <LigneFinanciere
              libelle="Prime CEE estimée"
              montant={d.financier.ceeAmountCents}
              negatif
              couleur="#4ade80"
            />
          </View>
        </View>

        {/* Le reste à charge est l'élément visuel principal de la page. */}
        <View
          style={{
            backgroundColor: COULEURS.flamme,
            borderRadius: 10,
            paddingVertical: 16,
            paddingHorizontal: 14,
            marginTop: 6,
            alignItems: 'center',
          }}
        >
          <Text style={{ color: COULEURS.blanc, fontSize: 8.5, fontFamily: 'Helvetica-Bold', letterSpacing: 1.5 }}>
            RESTE À CHARGE
          </Text>
          <Text
            style={{
              color: COULEURS.blanc,
              fontSize: 34,
              fontFamily: 'Helvetica-Bold',
              lineHeight: 1.2,
              marginTop: 4,
            }}
          >
            {`${euroCourt(d.financier.remainingCostCents)}  TTC`}
          </Text>
          <Text style={{ color: COULEURS.blanc, fontSize: 8, lineHeight: 1.4, marginTop: 4 }}>
            après déduction de {euro(aidesTotal)} d'aides estimées
          </Text>
        </View>

        <View style={{ marginTop: 8 }}>
          <Text style={styles.petit}>
            Devis valable jusqu'au {dateFr(d.expireLe)}
            {d.remiseExpireLe
              ? ` · ${d.financier.discountLabel ?? 'Remise commerciale'} valable jusqu'au ${dateFr(d.remiseExpireLe)}`
              : ''}
          </Text>
          <Text style={styles.petit}>{d.textes.mentionAides ?? AIDS_DISCLAIMER}</Text>
          {d.textes.mentionBonus && <Text style={styles.petit}>{d.textes.mentionBonus}</Text>}
          <Text style={styles.petit}>{d.tvaMention}</Text>
        </View>

        <PiedDePage d={d} />
      </Page>

      {/* ============ PAGE 2 — VOTRE INSTALLATION COMPREND ============ */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h2}>VOTRE INSTALLATION COMPREND</Text>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {d.lignes
            .filter((l) => l.kind === 'PRESTATION')
            .map((ligne, index) => (
              <View
                key={index}
                style={{
                  width: '48%',
                  backgroundColor: COULEURS.mentheClair,
                  borderRadius: 6,
                  paddingVertical: 6,
                  paddingHorizontal: 8,
                  flexDirection: 'row',
                  gap: 5,
                }}
              >
                <Text style={{ color: COULEURS.menthe, fontFamily: 'Helvetica-Bold' }}>✓</Text>
                <Text style={{ fontSize: 8.5, flex: 1 }}>{ligne.label}</Text>
              </View>
            ))}
        </View>

        <Text style={styles.h2}>DÉTAIL DE LA PRESTATION</Text>
        <View style={styles.tableauEntete}>
          <Text style={[styles.gras, { flex: 3, fontSize: 8 }]}>DÉSIGNATION</Text>
          <Text style={[styles.gras, { flex: 2, fontSize: 8 }]}>RÉFÉRENCE</Text>
          <Text style={[styles.gras, { width: 30, fontSize: 8, textAlign: 'center' }]}>QTÉ</Text>
          <Text style={[styles.gras, { width: 70, fontSize: 8, textAlign: 'right' }]}>MONTANT TTC</Text>
        </View>

        {d.lignes
          .filter((l) => l.kind !== 'PRESTATION')
          .map((ligne, index) => (
            <View key={index} style={styles.tableauLigne} wrap={false}>
              <View style={{ flex: 3, paddingRight: 4 }}>
                <Text style={{ fontSize: 8.5 }}>{ligne.label}</Text>
                {ligne.description && <Text style={[styles.petit, { fontSize: 7 }]}>{ligne.description}</Text>}
              </View>
              <Text style={{ flex: 2, fontSize: 8, color: COULEURS.gris }}>{ligne.reference ?? '—'}</Text>
              <Text style={{ width: 30, fontSize: 8.5, textAlign: 'center' }}>{ligne.quantity}</Text>
              <Text style={{ width: 70, fontSize: 8.5, textAlign: 'right', fontFamily: 'Helvetica-Bold' }}>
                {ligne.includedInBase ? 'Inclus' : euro(ligne.totalCents)}
              </Text>
            </View>
          ))}

        <View style={[styles.carte, { marginTop: 12, backgroundColor: COULEURS.fond }]}>
          <LigneFinanciere libelle="Prix catalogue" montant={d.financier.catalogPriceCents} />
          {d.financier.discountAmountCents > 0 && (
            <LigneFinanciere
              libelle={d.financier.discountLabel ?? 'Remise commerciale'}
              montant={d.financier.discountAmountCents}
              negatif
              couleur={COULEURS.menthe}
            />
          )}
          <LigneFinanciere libelle="Prix après remise" montant={d.financier.priceAfterDiscountCents} fort />
          <LigneFinanciere libelle="MaPrimeRénov' estimée" montant={d.financier.mprAmountCents} negatif couleur={COULEURS.menthe} />
          <LigneFinanciere libelle="Prime CEE estimée" montant={d.financier.ceeAmountCents} negatif couleur={COULEURS.menthe} />
          <View style={styles.separateur} />
          <LigneFinanciere libelle="RESTE À CHARGE TTC" montant={d.financier.remainingCostCents} fort couleur={COULEURS.flamme} />
        </View>

        {d.produits.length > 0 && (
          <>
            <Text style={[styles.h2, { marginTop: 8 }]}>CARACTÉRISTIQUES TECHNIQUES</Text>
            {d.produits.map((produit, index) => (
              <View key={index} style={styles.carte}>
                <Text style={styles.gras}>
                  {produit.brand} {produit.range} — {produit.model}
                </Text>
                <Text style={styles.petit}>
                  Référence : {produit.commercialRef}
                  {produit.articleCode ? ` · Code article : ${produit.articleCode}` : ''}
                </Text>
                <Text style={styles.petit}>
                  {[
                    produit.heatingPowerW ? `Puissance : ${produit.heatingPowerW / 1000} kW` : null,
                    produit.powerSupply === 'TRIPHASE'
                      ? 'Alimentation : triphasé 400 V'
                      : produit.powerSupply === 'MONOPHASE'
                        ? 'Alimentation : monophasé 230 V'
                        : null,
                    produit.refrigerant ? `Fluide frigorigène : ${produit.refrigerant}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            ))}
          </>
        )}

        <PiedDePage d={d} />
      </Page>

      {/* ============ PAGE 3 — AIDES, CONDITIONS, SIGNATURE ============ */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h2}>AIDES ET FINANCEMENT DU PROJET</Text>
        <View style={styles.carte}>
          {d.profil && (
            <Text style={{ marginBottom: 4 }}>
              <Text style={styles.gras}>Profil de ressources retenu : </Text>
              {d.profil}
            </Text>
          )}
          <View style={styles.ligne}>
            <Text>MaPrimeRénov' estimée</Text>
            <Text style={styles.gras}>{euro(d.financier.mprAmountCents)}</Text>
          </View>
          <View style={styles.ligne}>
            <Text>Prime CEE estimée</Text>
            <Text style={styles.gras}>{euro(d.financier.ceeAmountCents)}</Text>
          </View>
          <View style={styles.separateur} />
          <View style={styles.ligne}>
            <Text style={styles.gras}>Total des aides estimées</Text>
            <Text style={styles.gras}>{euro(aidesTotal)}</Text>
          </View>
          <Text style={[styles.petit, { marginTop: 6 }]}>{d.textes.mentionAides ?? AIDS_DISCLAIMER}</Text>
        </View>

        <Text style={styles.h2}>MODALITÉS DE RÈGLEMENT</Text>
        <View style={styles.carte}>
          <Text>
            <Text style={styles.gras}>Mode de règlement retenu : </Text>
            {d.paiement.mode ? (LIBELLE_PAIEMENT[d.paiement.mode] ?? d.paiement.mode) : 'à préciser'}
          </Text>
          <Text style={[styles.petit, { marginTop: 2 }]}>
            Modes acceptés : virement bancaire, chèque, espèces uniquement pour un règlement inférieur à{' '}
            {euroCourt(d.paiement.plafondEspecesCents)}.
          </Text>
          {d.paiement.note && <Text style={[styles.petit, { marginTop: 2 }]}>{d.paiement.note}</Text>}
        </View>

        {d.dimensionnement && (
          <>
            <Text style={styles.h2}>DIMENSIONNEMENT</Text>
            <View style={styles.carte}>
              <Text>
                Déperditions estimées :{' '}
                <Text style={styles.gras}>
                  {d.dimensionnement.heatLossW !== null ? `${d.dimensionnement.heatLossW} W` : 'non calculées'}
                </Text>
                {'   ·   '}Puissance requise :{' '}
                <Text style={styles.gras}>
                  {d.dimensionnement.requiredPowerW !== null ? `${d.dimensionnement.requiredPowerW} W` : 'non calculée'}
                </Text>
              </Text>
              {d.dimensionnement.status !== 'CONFORME' && (
                <Text style={{ color: COULEURS.ambre, fontFamily: 'Helvetica-Bold', marginTop: 3 }}>
                  VALIDATION TECHNIQUE REQUISE — la référence retenue doit être confirmée par le professionnel
                  habilité avant installation.
                </Text>
              )}
              <Text style={[styles.petit, { marginTop: 3 }]}>
                La note de dimensionnement détaillée est jointe en annexe.
              </Text>
            </View>
          </>
        )}

        {d.textes.garantie && (
          <>
            <Text style={styles.h2}>GARANTIE</Text>
            <View style={styles.carte}>
              <Text style={{ fontSize: 8.5 }}>{d.textes.garantie}</Text>
            </View>
          </>
        )}

        {d.textes.dateInstallation && (
          <View style={[styles.carte, { backgroundColor: COULEURS.ambreClair }]}>
            <Text style={{ fontSize: 8.5, color: COULEURS.ambre }}>{d.textes.dateInstallation}</Text>
          </View>
        )}

        {(d.textes.cgv || d.textes.mentionsLegales) && (
          <>
            <Text style={styles.h2}>CONDITIONS ET MENTIONS</Text>
            <View style={styles.carte}>
              {d.textes.mentionsLegales && <Text style={{ fontSize: 7.5 }}>{d.textes.mentionsLegales}</Text>}
              {d.textes.cgv && <Text style={{ fontSize: 7.5, marginTop: 4 }}>{d.textes.cgv}</Text>}
            </View>
          </>
        )}

        {d.alertes.length > 0 && (
          <View style={[styles.carte, { backgroundColor: COULEURS.ambreClair, borderColor: COULEURS.ambre }]}>
            <Text style={[styles.h3, { color: COULEURS.ambre }]}>POINTS À CONFIRMER</Text>
            {d.alertes.map((alerte, index) => (
              <Text key={index} style={{ fontSize: 7.5, color: COULEURS.ambre }}>
                • {alerte}
              </Text>
            ))}
          </View>
        )}

        <Text style={styles.h2}>BON POUR ACCORD</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={[styles.carte, { flex: 1, height: 110 }]}>
            <Text style={styles.h3}>L'ENTREPRISE</Text>
            <Text style={styles.petit}>{d.entreprise.name ?? ''}</Text>
            {d.entreprise.rgeLabel && <Text style={styles.petit}>{d.entreprise.rgeLabel}</Text>}
            {d.entreprise.insurance && <Text style={styles.petit}>{d.entreprise.insurance}</Text>}
          </View>
          <View style={[styles.carte, { flex: 1, height: 110 }]}>
            <Text style={styles.h3}>LE CLIENT</Text>
            <Text style={styles.petit}>
              Mention « Bon pour accord », date et signature. Signature électronique horodatée depuis le CRM.
            </Text>
          </View>
        </View>

        <PiedDePage d={d} />
      </Page>
    </Document>
  );
}
