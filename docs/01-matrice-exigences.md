# Matrice des exigences — CRM Rapide Chauffage V1

Légende du statut des données, reprise du cahier des charges (§0) :

| Statut | Signification |
|---|---|
| **VÉRIFIÉ** | Confirmé par une source officielle ou la documentation Bosch fournie. |
| **RÈGLE MÉTIER** | Décision commerciale communiquée pour cette V1. Paramétrable et traçable. |
| **À RENSEIGNER** | Donnée non fournie par le cahier des charges. Structure créée, valeur vide, marquée « PARAMÉTRAGE / VALIDATION REQUIS ». |

---

## 1. Parcours commercial

| Exigence | Implémentation | Donnée disponible | Donnée à valider |
|---|---|---|---|
| Créer le client | `/opportunites/nouveau` — civilité, nom, prénom, téléphone, e-mail, adresse, CP, ville ; département déduit du code postal | VÉRIFIÉ (structure) | — |
| Adresse de chantier distincte | Case à cocher sur la fiche client, `Property` séparée de `Customer` | RÈGLE MÉTIER | — |
| Renseigner le logement | `/opportunites/[id]/logement` — type, surfaces, HSP, année, isolation, chauffage, émetteurs, ECS, zone climatique, mono/tri, PDL/PRM, Linky, puissance, n° de série | VÉRIFIÉ (structure) | — |
| Profil d'aides automatique | `classifyIncomeProfile` — BLEU / JAUNE / VIOLET / ROSE | **VÉRIFIÉ** — plafonds ANAH 2026 | — |
| Zone IDF / hors IDF | Déduite du département, modifiable par le commercial | VÉRIFIÉ | — |
| Calcul des aides | `calculateAids` — MPR + CEE | MPR **VÉRIFIÉ** ; CEE **RÈGLE MÉTIER** | Opérateur, campagne et preuve du barème CEE |
| Reste à charge immédiat | Écran Aides puis écran Prix, bloc financier visuel | RÈGLE MÉTIER | — |
| Dimensionnement Air/Eau | `calculateAirWaterSizing` + note PDF | Méthode **RÈGLE MÉTIER** | **Coefficients G et table Tbase** |
| Recommandation Bosch | `Product` + `ProductPerformancePoint` | **VÉRIFIÉ DOCUMENT** (brochure) | Puissances disponibles aux conditions |
| Modifier la recommandation | Écran Solution — toute référence active est sélectionnable | RÈGLE MÉTIER | — |
| Ajouter des options | Écran Prix, recalcul immédiat côté serveur | **RÈGLE MÉTIER** (tarifs V1) | — |
| Générer un devis professionnel | `QuoteVersion` + PDF 3 pages | RÈGLE MÉTIER | Mentions légales, CGV, TVA |
| Afficher prix / bonus / aides / reste à charge | Ordre d'affichage imposé respecté partout | RÈGLE MÉTIER | — |
| Faire signer | Signature manuscrite horodatée, PDF figé, empreinte SHA-256 | RÈGLE MÉTIER | Prestataire de signature à choisir |
| PDF définitif | Chiffré au repos, servi par route authentifiée | — | — |
| Documents administratifs | `/documents`, après accord uniquement | RÈGLE MÉTIER | — |
| Photos et informations chantier | `/visite` — 11 catégories, prise directe ou import | RÈGLE MÉTIER | — |
| Dossier structuré au back-office | `/dossier` + PDF rapport de visite + tâches automatiques | RÈGLE MÉTIER | — |

## 2. Moteur d'aides

| Exigence | Implémentation | Statut |
|---|---|---|
| Plafonds de ressources 2026, IDF et hors IDF, 1 à 5 personnes | `AidThreshold` — 12 lignes | **VÉRIFIÉ** (ANAH 2026) |
| Majoration par personne au-delà de 5 | Ligne `isIncrement`, appliquée autant de fois que nécessaire | **VÉRIFIÉ** |
| ROSE = RFR strictement supérieur au plafond VIOLET | Comparaison `<=` sur les trois seuils | **VÉRIFIÉ** |
| MPR PAC Air/Eau 5 000 / 4 000 / 3 000 / 0 € | `AidAmount` sans condition de surface | **VÉRIFIÉ** |
| CEE Bleu 8 650 €, autres 4 780 € (90–200 m²) | `AidAmount` avec bornes de surface | **RÈGLE MÉTIER** |
| Décote de 1 500 € sous 90 m² | `reductionBelowAreaM2` / `reductionBelowAreaCents` | **RÈGLE MÉTIER** |
| Au-delà de 200 m² : aucun calcul automatique | Alerte bloquante « validation administrative requise » | **RÈGLE MÉTIER** |
| Ballon thermodynamique : aucune aide intégrée | Aucun montant ajouté + mention de la formulation correcte | **RÈGLE MÉTIER** |
| Barèmes datés, versionnés, désactivables | `validFrom` / `validUntil` / `active` / `version` | — |
| Aucune CEE Air/Air sans barème dédié | Aucun barème Air/Air seedé → alerte bloquante | **RÈGLE MÉTIER** |

## 3. Tarifs

| Configuration | Montant TTC | Implémentation |
|---|---|---|
| PAC Air/Eau + ballon électrique (jusqu'à 200 m²) | 16 390 € | `AIR_EAU_BASE`, condition `maxHeatedAreaM2: 200` |
| Kit bi-zone | + 2 000 € | `AIR_EAU_OPT_BI_ZONE` |
| Triphasé | + 500 € | `AIR_EAU_OPT_TRIPHASE`, exige un logement triphasé |
| Ballon thermodynamique | + 1 500 € | `AIR_EAU_OPT_BALLON_THERMO` |
| 1 split 3,5 kW | 5 190 € | `AIR_AIR_1_SPLIT_35` |
| 1 split 5 kW | 5 690 € | `AIR_AIR_1_SPLIT_50` |
| 2 / 3 / 4 / 5 splits | 7 190 / 8 190 / 9 190 / 10 990 € | `AIR_AIR_N_SPLITS` |
| Pompe de relevage | + 180 € | `AIR_AIR_OPT_POMPE_RELEVAGE` |
| Entretien annuel | 179 € | `SERVICE_ENTRETIEN_ANNUEL`, hors total projet |
| Remise commerciale - Bonus écologique | 1 382 €, 28 jours | `Discount` |

## 4. Catalogue Bosch

| Gamme | Références | Statut |
|---|---|---|
| Compress 3800i AW | 7 références (4 / 6 / 7 / 10 / 13 O-S ; 10 / 13 O-T) | **VÉRIFIÉ DOCUMENT** — brochure mai 2026 |
| Climate 3000i | 4 sets avec codes article 7 733 701 735 à 738 | **VÉRIFIÉ DOCUMENT** — brochure 2024 |
| Climate 5000 M | 7 groupes avec codes article 7 733 701 932 à 938 | **VÉRIFIÉ DOCUMENT** — brochure 2024 |
| Unités intérieures multi-split | *aucune* | **À RENSEIGNER** — non fournies |
| Modules intérieurs Air/Eau (AWEi, AWMi, AWMHi) | Désignations seules, créées inactives | **À RENSEIGNER** — références commerciales exactes |
| Puissances disponibles aux conditions | *aucune* | **À RENSEIGNER** — bloque la conformité de la note |

## 5. Ce qui reste à renseigner (visible dans la console d'administration)

| Point | Conséquence tant que non renseigné |
|---|---|
| Coefficients de déperdition (10 lignes) | Le dimensionnement affiche « PARAMÉTRAGE / VALIDATION REQUIS » et ne propose aucune machine. |
| Table Tbase Air/Eau validée | Aucune note de dimensionnement opposable ne peut être émise. |
| Opérateur / campagne / preuve CEE | Le montant CEE est calculé mais signalé comme non contractualisé. |
| Texte de garantie commerciale 10 ans | Aucun bloc garantie sur le devis. |
| CGV et mentions légales | Absentes du devis, signalées à chaque édition. |
| Taux de TVA | Le devis mentionne « TVA applicable : PARAMÉTRAGE / VALIDATION REQUIS ». |
| Coordonnées, SIRET, RGE, assurance | Champs vides sur le devis et la note. |
| Points de performance constructeur | La comparaison porte sur la puissance nominale → VALIDATION TECHNIQUE REQUISE. |
| Rattachement département → zone climatique | Le commercial choisit la zone manuellement. |

## 6. Ce qui n'a volontairement pas été fait

Conformément au §32 du cahier des charges :

- aucun module de financement, crédit, mensualité ou simulateur bancaire ;
- aucun calcul d'économies d'énergie destiné à convaincre le client ;
- aucune comptabilité, gestion RH, marketing automation ou ERP ;
- aucun prix « harmonisé » ou modifié pour paraître plus cohérent ;
- aucune gamme Bosch hors Compress 3800i AW, Climate 3000i et Climate 5000 M ;
- aucune caractéristique technique générée à la volée par un modèle de langage.
