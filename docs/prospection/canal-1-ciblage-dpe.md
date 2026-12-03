# Canal 1 — Ciblage open data : DPE (ADEME) × revenus carroyés (INSEE)

## L'idée en une phrase

On ne connaît pas le revenu d'un foyer, mais on peut savoir **quelles rues**
concentrent des **maisons chauffées au fioul ou au gaz, classées E, F ou G**,
dans des **carreaux de 200 m à revenus modestes** où vivent surtout des
**propriétaires**. Ces rues reçoivent un courrier qui renvoie vers le
simulateur d'éligibilité. Le foyer intéressé prend lui-même contact.

```
 ADEME : DPE « maison »          INSEE : Filosofi 200 m
 (adresse, énergie, étiquette)   (niveau de vie, pauvreté, propriétaires)
            │                                 │
            └──────────► carreau 200 m ◄──────┘
                              │
                    score 0–100 par maison
                              │
                 agrégation par rue + code zone
                              │
   zones.csv ─► tournée de boîtage / courrier ─► QR code ?z=CODE ─► simulateur
                                                                     │
                                  bilan-campagne.mts ◄── retours par code zone
```

## Ce que l'outil ne fait pas

- **Il ne détermine aucune éligibilité.** Le niveau de vie Filosofi est une
  moyenne de carreau. Le profil Bleu ou Jaune se vérifie uniquement sur l'avis
  d'imposition (RFR), dans le CRM, après accord du client.
- **Il ne fournit ni nom ni téléphone.** L'open data DPE ne contient ni l'un
  ni l'autre, et il ne faut pas en rechercher.
- **Les poids du score sont des heuristiques de départ.** Ils deviennent des
  poids mesurés après la première vague (voir « Boucle de calibrage »).

---

## 1. Récupérer les données

### DPE — ADEME (automatique)

```bash
# Contrôle préalable : les noms de champs n'ont pas changé
npx tsx scripts/prospection/telecharger-dpe.mts --verifier

# Toutes les maisons du département (toutes étiquettes, toutes énergies)
npx tsx scripts/prospection/telecharger-dpe.mts --departement 69
```

Jeu utilisé : « DPE Logements existants (depuis juillet 2021) »
(`dpe03existant`) sur data.ademe.fr, sous Licence Ouverte Etalab 2.0.

On télécharge volontairement tout. Le moteur garde le **DPE le plus récent de
chaque adresse** avant de filtrer, ce qui écarte les maisons déjà passées à la
PAC ou déjà rénovées.

Si `--verifier` signale un champ manquant, corrigez `CHAMPS_DPE_ADEME` dans
`src/lib/prospection/ciblage.ts`. La commande liste les champs disponibles.

### Revenus carroyés — INSEE Filosofi (manuel, une fois)

1. Sur insee.fr, cherchez « Revenus, pauvreté et niveau de vie — données
   carroyées » et prenez le **millésime le plus récent, carreaux de 200 m,
   France métropolitaine**.
2. Prenez le format CSV. Si seul le GeoPackage est proposé, convertissez-le :
   `ogr2ogr -f CSV carreaux_200m_met.csv carreaux_200m_met.gpkg`
3. Déposez le fichier dans `prospection-data/`, dossier exclu de git.

Colonnes lues : `idcar_200m`, `ind`, `men`, `ind_snv`, `men_pauv`,
`men_prop`, `men_mais` et, si elle est présente, `i_est_200`. La casse est
indifférente.

## 2. Lancer le ciblage

```bash
npx tsx scripts/prospection/cibler.mts \
  --dpe prospection-data/dpe-69.ndjson \
  --filosofi prospection-data/carreaux_200m_met.csv \
  --url-base https://VOTRE-SITE/eligibilite
```

| Fichier | Contenu | Usage |
|---|---|---|
| `zones.csv` | Une ligne par rue : nombre de maisons cibles, fioul/gaz, étiquettes, score moyen, potentiel, niveau de vie moyen du carreau, **code zone**, **URL du QR code** | Plan de tournée, commande d'impression |
| `carreaux.geojson` | Carreaux colorables par score | uMap (umap.openstreetmap.fr) ou QGIS : glisser-déposer |
| `rapport.md` | Contrôles qualité et top 15 | À relire avant chaque vague |
| `adresses.csv` | Option `--adresses` seulement : une ligne par maison | Courrier adressé (voir § 4, RGPD) |

**Tri recommandé : `potentiel`** (somme des scores). Une rue de 25 maisons
notées 70 rapporte plus en boîtage qu'une impasse de 3 maisons notées 90.

### Le score (0–100)

| Composante | Poids par défaut | Calcul |
|---|---|---|
| Énergie | 35 | fioul 1 · GPL et charbon 0,9 · gaz 0,7 |
| Étiquette | 15 | G 1 · F 0,85 · E 0,6 |
| Revenus | 30 | 1 − rang centile du niveau de vie moyen du carreau |
| Pauvreté | 10 | rang centile de la part de ménages pauvres |
| Propriétaires | 10 | part de ménages propriétaires du carreau |

Les carreaux de moins de 30 % de propriétaires sont exclus, car on y trouve
surtout des locataires. Une rue doit compter au moins 3 maisons cibles.
**Une donnée manquante vaut 0** : on ne présume jamais un revenu modeste.

Pour modifier les réglages, passez un fichier JSON avec `--parametres` :

```json
{ "poids": { "energie": 40, "etiquette": 10, "revenus": 30, "pauvrete": 10, "proprietaires": 10 },
  "etiquettesCibles": ["F", "G"], "logementsMinParRue": 5 }
```

## 3. Boucle de calibrage

Chaque courrier porte un QR code `?z=CODE_ZONE`. À chaque contact reçu, on
note le code dans un tableur à deux colonnes `code_zone;statut`, avec un statut
parmi `REPONSE`, `QUALIFIE` ou `SIGNE`. Puis :

```bash
npx tsx scripts/prospection/bilan-campagne.mts \
  --zones prospection-data/campagne-2026-12-03/zones.csv --retours retours.csv
```

L'outil sort le taux de réponse par tranche de score et par rue. Si le taux ne
monte pas avec le score, la pondération est fausse : ajustez `--parametres`
avant la vague suivante. Si les courriers distribués diffèrent du nombre de
maisons cibles (boîtage de toute la rue, par exemple), ajoutez une colonne
`envois` dans `zones.csv`.

Démarrage conseillé : une **vague test de 1 000 à 2 000 courriers** répartis
sur toutes les tranches de score, y compris les basses, pour mesurer le
gradient. Ensuite, on concentre les envois sur les tranches rentables.

---

## 4. Conformité — À FAIRE VALIDER PAR UN JURISTE AVANT LA PREMIÈRE VAGUE

Le secteur de la rénovation énergétique est le plus surveillé de France en
matière de démarchage (DGCCRF, CNIL, Pôle national CEE). Les points ci-dessous
servent de liste de contrôle. Ils ne remplacent pas une validation juridique.

### Démarchage

- **Téléphone : interdit** pour la rénovation énergétique (loi n° 2020-901 du
  24 juillet 2020). Ce canal n'appelle personne : c'est le foyer qui écrit ou
  appelle après avoir lu le courrier.
- **La loi n° 2025-594 du 30 juin 2025** contre les fraudes aux aides publiques
  a durci les interdictions de démarchage dans ce secteur. Faites confirmer par
  écrit que le **courrier postal** et le **boîtage** restent autorisés pour
  votre activité, sous la forme exacte prévue.
- Pas de porte-à-porte en suite de tournée.

### Contenu du courrier

- **Aucune confusion avec un organisme public** : ni Marianne, ni « France
  Rénov' », ni « ANAH » ou « service public » comme expéditeur, ni mise en page
  imitant un courrier administratif. L'entreprise est identifiée en clair
  (raison sociale, SIRET, n° RGE).
- **Ni « gratuit », ni « 1 € », ni « sans reste à charge » générique.** Le reste
  à charge se calcule pour chaque foyer, après vérification de son RFR.
- Aucun montant d'aide qui n'ait été validé sur le barème CEE en vigueur
  (cf. `docs/02-points-bloquants.md`, point 1).
- Pas d'injonction ni d'urgence artificielle (« obligation », « dernier
  délai »).

### Données personnelles (RGPD)

- **Une adresse est une donnée personnelle**, même sans nom.
  `adresses.csv` est donc un traitement de données personnelles. Le format par
  rue (`zones.csv`) l'est beaucoup moins.
- Base légale envisageable : l'intérêt légitime (prospection postale), à
  documenter, avec une mise en balance et une ligne au registre des
  traitements.
- **Information de la personne** (art. 14 RGPD), car les données ne viennent pas
  d'elle : la source (base publique DPE de l'ADEME), la finalité, le
  responsable, la durée de conservation et le **droit d'opposition**. Le modèle
  de courrier contient ce bloc.
- Tenez une **liste d'opposition** interne et retirez-en les adresses avant
  chaque vague.
- Le **« Stop pub »** s'applique au boîtage non adressé : il faut le respecter.
- Conservation : supprimez `adresses.csv` à la fin de la campagne, au plus tard
  après le bilan.
- `prospection-data/` est exclu de git. Ne versionnez jamais ces fichiers.

### Licences

- Données ADEME et INSEE sous Licence Ouverte : citez la source dans le
  courrier et dans tout document diffusé.

---

## 6. Simulateur public et suivi des demandes (dans le CRM)

- **`/eligibilite?z=CODE_ZONE`** est la page publique visée par le QR code. Elle
  pose cinq questions (propriétaire occupant, maison, chauffage, code postal et
  nombre de personnes, RFR). Elle estime le profil avec le **barème ANAH actif
  du CRM** (`PLAFONDS_RESSOURCES`) et ne promet aucun montant. Le **RFR déclaré
  n'est jamais conservé**. Une demande n'est enregistrée que si la personne
  laisse son nom et son téléphone, coche l'accord, et que son verdict n'est pas
  « hors cible ».
- **`/prospects`**, réservé au commercial, au back-office et à
  l'administrateur, liste les demandes à rappeler et permet de changer leur
  statut. Le statut « Opposition » **efface aussitôt** le nom, le téléphone et
  l'e-mail, mais garde le code zone pour le bilan.
- **`/api/prospects/retours`** exporte directement le `retours.csv` attendu par
  `bilan-campagne.mts`, sans aucune coordonnée personnelle.
- L'URL à passer à `--url-base` est donc `https://<domaine du CRM>/eligibilite`.

## 7. Toute la France en une commande

```bash
sh scripts/prospection/campagne-france.sh prospection-data/france https://<domaine>/eligibilite
npx tsx scripts/prospection/fusionner.mts --dossier prospection-data/france
```

Le script traite les 96 départements métropolitains un par un et reprend où il
s'est arrêté. Comptez environ 2 h pour 4,8 millions de DPE. Les DROM sont
exclus, car leurs carreaux INSEE utilisent d'autres projections. La fusion
produit `zones-france.csv` (classement national), `adresses-france.csv` et
`synthese.md`.

Node ne passe par un proxy HTTP que si `NODE_USE_ENV_PROXY=1` est défini
(Node ≥ 22.21). Le script le définit lui-même.

## 8. Tout centraliser dans le CRM (module Prospection)

```bash
npx tsx scripts/prospection/importer-crm.mts --dossier prospection-data/france
```

L'import charge `zones-france.csv` (rues) et `adresses-france.csv` (maisons)
dans la base du CRM. On peut le relancer : les indicateurs des rues sont mis à
jour, leur statut et leur vague sont conservés, et les adresses de la liste
d'opposition sont écartées. Comptez environ 1 min 15 pour la France entière.

| Écran | Rôle |
|---|---|
| `/prospection` | Tableau de bord : rues, adresses, vagues, demandes, résultats par département |
| `/prospection/zones` | Rues filtrables (département, statut, score), constitution des vagues |
| `/prospection/vagues` | Vagues d'envoi (boîtage ou courrier), exports pour l'imprimeur, bilan |
| `/prospects` | Demandes du simulateur, notes, conversion en dossier client |
| `/prospection/opposition` | Liste d'opposition : seule l'empreinte de l'adresse est gardée |

L'adresse imprimée dans les QR codes se règle dans Administration → Paramètres
(`PROSPECTION_URL_BASE`). Chaque export d'adresses est inscrit au journal.

---

## 5. Fichiers

| Fichier | Rôle |
|---|---|
| `src/lib/prospection/projections.ts` | Lambert 93 ↔ WGS84 ↔ LAEA, identifiant de carreau |
| `src/lib/prospection/ciblage.ts` | Moteur pur : normalisation, dédoublonnage, score, agrégation, bilan |
| `src/lib/prospection/csv.ts` | Lecture et écriture CSV sans dépendance |
| `scripts/prospection/telecharger-dpe.mts` | Téléchargement ADEME paginé |
| `scripts/prospection/cibler.mts` | Croisement et fichiers de campagne |
| `scripts/prospection/bilan-campagne.mts` | Taux de retour, calibrage |
| `tests/prospection.test.ts` | Projections contre les points de référence IOGP, règles de ciblage |
| `docs/prospection/courrier-canal-1.md` | Modèles de courrier |
| `scripts/prospection/campagne-france.sh` · `fusionner.mts` | Traitement national et consolidation |
| `src/lib/prospection/eligibilite.ts` · `src/app/eligibilite/` | Simulateur public |
| `src/app/(app)/prospects/` · `src/app/api/prospects/retours/` | Suivi des demandes, export des retours |
| `scripts/prospection/importer-crm.mts` · `src/lib/prospection/crm.ts` · `src/app/(app)/prospection/` | Module Prospection du CRM |
