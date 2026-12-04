# Canal 2 — acheteurs récents d'une maison énergivore (DVF × DPE)

> ## ⚠ À lire avant tout envoi : point juridique bloquant, à valider par un juriste
>
> Les données DVF (« Demandes de valeurs foncières ») sont publiées en
> application de l'article **L112 A du livre des procédures fiscales (LPF)**.
> Leurs conditions de réutilisation sont fixées par les articles
> **R112 A-1 à R112 A-3** du LPF (décret n° 2018-1350 du 28 décembre 2018) et
> rappelées dans les conditions d'utilisation publiées avec le jeu de données
> sur data.gouv.fr. Elles comportent, à notre connaissance :
>
> 1. **l'interdiction de toute réutilisation ayant pour objet ou pour effet
>    la réidentification des personnes concernées** (vendeurs, acquéreurs) ;
> 2. **l'interdiction d'indexer ces données par des moteurs de recherche
>    externes** (pas de mise en ligne publique, page par page, adresse par
>    adresse).
>
> Ce que cela implique pour ce canal :
>
> - **Un courrier adressé à la maison qui vient d'être vendue vise, par
>   construction, la personne qui l'a achetée.** Même sans nom (« Au
>   résident »), l'adresse d'un bien vendu à une date connue est une donnée
>   personnelle de l'acquéreur, et l'envoi a pour finalité de le joindre en
>   raison de la vente. Le risque est donc élevé que cette réutilisation soit
>   regardée comme une **réidentification à des fins de prospection
>   commerciale**, contraire à l'article R112 A-3 du LPF et aux conditions
>   d'utilisation de DVF — indépendamment du RGPD.
> - L'absence de nom, de prix et d'identifiant de mutation dans nos fichiers
>   **réduit** le risque mais **ne le supprime pas** : c'est la finalité
>   (toucher l'acheteur parce qu'il a acheté) qui pose problème.
> - L'interdiction d'indexation est respectée : les listes restent dans le CRM,
>   derrière authentification, et ne sont jamais publiées.
>
> **Décision : aucun courrier du canal 2 ne part tant qu'un juriste n'a pas
> validé par écrit la réutilisation de DVF pour un courrier adressé.** La
> chaîne technique (calcul, import, vagues, export) est prête, mais le
> lancement est suspendu à cette validation.
>
> Le texte exact de l'article R112 A-3 et les conditions d'utilisation n'ont
> pas pu être relus depuis l'environnement de développement (Légifrance et
> data.gouv.fr non accessibles par le réseau) : **le juriste doit les relire
> dans leur version en vigueur** (Légifrance, page du jeu « Demandes de valeurs
> foncières géolocalisées » sur data.gouv.fr).
>
> **Repli sans difficulté de réidentification, à proposer au juriste** :
> utiliser DVF seulement de façon agrégée, par exemple compter les ventes
> récentes de maisons par rue pour prioriser des rues du canal 1 en boîtage
> NON adressé (« Aux habitants de la rue… »), sans jamais cibler une maison
> vendue en particulier.

## 1. Principe

Une maison vendue doit avoir un DPE (obligatoire à la vente). Si ce DPE,
établi autour de la vente, indique un chauffage fossile et une étiquette E,
F ou G, le nouvel occupant emménage dans une maison énergivore : c'est le
moment où l'on décide des travaux. On repère ces maisons en croisant :

- **DVF géolocalisées** (Etalab, `files.data.gouv.fr/geo-dvf/latest/csv/<année>/departements/<dep>.csv.gz`,
  Licence Ouverte 2.0, sous les conditions ci-dessus) ;
- **DPE ADEME** « maison » déjà téléchargés pour le canal 1
  (`prospection-data/france/dpe/<dep>.ndjson`, toutes énergies et étiquettes).

Aucun nom, aucun prix, aucun identifiant de mutation n'est conservé : le CSV
et la base ne gardent que l'adresse BAN du DPE, la date de la vente, le DPE
(date, numéro, énergie, étiquette) et le score.

## 2. Règles (moteur pur `src/lib/prospection/dvf.ts`)

**Ventes retenues** : `nature_mutation` = « Vente » et `type_local` =
« Maison » ; échanges, VEFA, adjudications, terrains, appartements et
dépendances sont écartés. Vente datée des **N derniers mois** avant la date
de référence (paramètre `--mois`, défaut 24 ; référence = date du jour, ou
`--reference`). Si une même adresse a été vendue plusieurs fois, la vente la
plus récente compte.

**Rapprochement vente ↔ DPE** (dans cet ordre) :

1. **Adresse identique** : numéro + indice (bis, ter, quater, lettre) + voie +
   code postal + **commune** (`code_commune` DVF = `code_insee_ban` DPE),
   normalisés avec `normaliserAdresse`. Le type de voie abrégé de DVF (codes
   FANTOIR : AV, RTE, IMP, ALL, CHE, BD, PL…) est développé, ainsi que
   quelques abréviations (ST, STE, DR, GAL, MAL…) ; les articles (de, du, la,
   les…) sont ignorés. Plusieurs communes partagent souvent un code postal :
   sans la commune, « 12 rue de l'Église » de deux villages voisins se
   confondaient.
   - **Repli communes nouvelles** : mêmes numéro, voie et code postal, codes
     commune différents (fusion de communes, code INSEE pas encore aligné
     d'une source à l'autre) → accepté seulement si les deux points sont à
     **moins de 200 m**.
   - **Garde-fou de distance** : dès que les deux points sont connus, un
     rapprochement par adresse à **plus de 200 m** est **rejeté**, même
     commune comprise. Un rejet n'empêche pas le repli géographique (2).
2. **À défaut, rapprochement géographique** : point DVF (centre de la parcelle)
   à **moins de 30 m** du point BAN du DPE **et même numéro** (indice
   compris). Pas de rapprochement géographique sans numéro (lieux-dits trop
   ambigus). Entre deux candidats, le plus proche l'emporte.

**DPE retenu** : le **plus récent de l'adresse**, toutes énergies et
étiquettes confondues (`dernierDpeParAdresse`, puis dédoublonnage sur la clé
numéro|voie|CP|commune). Il doit être établi **entre 12 mois avant et 3 mois après la
vente** (bornes incluses). Une maison passée à la PAC ou rénovée après la
vente a un DPE plus récent : elle sort de la cible.

**Cible** : maison, énergie fossile (fioul, gaz, GPL, charbon) et étiquette
E, F ou G — mêmes listes que le canal 1.

**Score 0–100** : `35 × énergie + 15 × étiquette + 50 × récence`, ramené à 100.
Valeurs d'énergie et d'étiquette du canal 1 (fioul 1, GPL et charbon 0,9,
gaz 0,7 ; G 1, F 0,85, E 0,6). Récence : 1 pour une vente à la date de
référence, 0 à N mois, linéaire entre les deux. Les poids gardent le rapport
35/15 du canal 1 ; les 50 points que le canal 1 donne aux composantes de zone
(revenus, pauvreté, propriétaires, sans objet ici) vont à la récence. C'est
une **heuristique de départ**, à recalibrer avec les taux de retour. Une
donnée manquante vaut 0.

## 3. Commandes

```sh
export NODE_USE_ENV_PROXY=1 NODE_NO_WARNINGS=1
# un département (test)
npx tsx scripts/prospection/acheteurs-dvf.mts --departement 23
# toute la métropole (96 départements, Corse comprise), puis import en base
npx tsx scripts/prospection/acheteurs-dvf.mts --france --importer
# import seul des CSV déjà produits
set -a; . ./.env; set +a
npx tsx scripts/prospection/acheteurs-dvf.mts --importer-seul
```

Options : `--mois`, `--reference AAAA-MM-JJ`, `--dpe <dossier>`,
`--sortie <dossier>`, `--forcer` (recalcul sans retéléchargement des DVF en
cache), `--reimporter`.

Sorties dans `prospection-data/acheteurs/` (hors dépôt) : `<dep>.csv`
(liste d'adresses, « ; », Excel), `<dep>.json` (bilan), `synthese.json`,
fichiers DVF en cache dans `dvf/<année>/`.

**Reprise** : un département dont le CSV et le bilan existent est sauté ; les
DVF déjà téléchargés sont réutilisés ; chaque département importé est marqué
(`<dep>.importe`), et l'import est de toute façon idempotent.

**Import** (`AdresseProspection`) : source `ACHAT_DVF`, `dateAchat` = date de
la vente, `codeZone` null, clé `cleAdresse(adresse BAN)`, `skipDuplicates`.
Si l'adresse existe déjà (canal 1, source `DPE_FILOSOFI`), elle **bascule en
`ACHAT_DVF`** : source, date d'achat, DPE et score sont mis à jour (l'achat
récent prime ; le score est recalculé selon la règle du canal 2 pour que le
tri de la page soit cohérent). Son code zone et sa vague éventuelle sont
conservés : elle reste dans l'export de sa rue. Les adresses présentes dans
`OppositionAdresse` sont écartées.

**Une maison, un seul courrier.** Une adresse dont la rue (code zone) est
déjà dans une vague n'est ni affichée « sans vague » ni affectable
directement (page Acheteurs : la rue et sa vague sont affichées sur la
ligne). À l'inverse, si une rue est ajoutée à une vague alors que certaines
de ses adresses sont déjà affectées directement à une AUTRE vague, ces
adresses restent dans cette autre vague et sont **exclues** de l'export
d'adresses de la vague de la rue (avertissement à l'ajout et sur la fiche de
la vague). Dans l'export d'une vague, chaque adresse ne sort qu'une fois ;
le compte des adresses directes exclut celles d'une rue de la même vague, et
il est figé (`Vague.envoisDirects`) au passage en « distribuée ».

**Remise au propre** : `scripts/prospection/reinitialiser-acheteurs.mts`
rend au canal 1 toute adresse `ACHAT_DVF` présente dans
`prospection-data/france/adresses-france.csv` (source, date d'achat vide,
score et DPE du fichier), supprime les `ACHAT_DVF` absentes de ce fichier et
d'aucune vague, relance le calcul sur toute la France (`--forcer`, sans
retéléchargement des DVF en cache), réimporte, puis contrôle qu'aucun
rapprochement par adresse des CSV ne dépasse 200 m.

Réseau : `files.data.gouv.fr` redirige vers `geo-dvf.s3.sbg.io.cloud.ovh.net`
(hôte ajouté à l'environnement de développement).

## 4. Chiffres obtenus (exécution du 4 décembre 2026, règle corrigée : commune + 200 m)

Référence 2026-12-04, ventes des 24 derniers mois. Fichiers DVF disponibles :
2021 à 2025 ; **la dernière vente publiée est du 31 décembre 2025** (publication
semestrielle). La fenêtre effective va donc du 5 décembre 2024 au
31 décembre 2025 : les acquéreurs les plus récents ont emménagé il y a environ
11 mois, et la récence maximale vaut ≈ 0,54.

| Étape | Nombre |
|---|---:|
| Départements traités | 96 |
| dont absents de DVF (Alsace-Moselle : livre foncier) | 3 (57, 67, 68) |
| Lignes « Vente × Maison » lues (fichiers 2024 et 2025) | 1 148 662 |
| Maisons vendues dans la fenêtre (adresses distinctes) | 526 258 |
| Rapprochées d'un DPE | 369 355 |
| — par adresse | 337 914 |
| — par proximité (< 30 m, même numéro) | 31 441 |
| Rapprochements par adresse rejetés par la règle corrigée | 2 356 |
| — autre commune, sans point à moins de 200 m | 693 |
| — points à plus de 200 m | 1 663 |
| DPE le plus récent établi entre −12 et +3 mois de la vente | 258 910 |
| **Cibles (fossile + E/F/G)** | **56 191** |
| — rapprochées par adresse / par proximité | 51 612 / 4 579 |
| Importées en base (`ACHAT_DVF`) | 56 191 |
| — nouvelles adresses | 2 759 |
| — adresses du canal 1 basculées en `ACHAT_DVF` | 53 432 |
| Écartées (opposition) | 0 |

Contrôle : aucune cible rapprochée par adresse n'a ses deux points à plus de
200 m (distance maximale 200 m). Les chiffres de l'exécution précédente
(clé sans commune ni garde-fou de distance : 340 015 par adresse,
56 279 cibles) sont caducs ; les 53 512 adresses du canal 1 qu'elle avait
basculées ont été restaurées depuis `adresses-france.csv` avant le
réimport.

Départements les plus fournis : Nord (4 544), Pas-de-Calais (2 511),
Seine-Maritime (1 777), Seine-et-Marne (1 389), Loire-Atlantique (1 239).
Répartition : gaz E 19 643, fioul F 8 655, gaz F 8 380, fioul E 7 835,
fioul G 7 115, gaz G 2 954, GPL 1 446, charbon 163.

Les maisons vendues sans DPE rapproché sont surtout des maisons dont le DPE
est antérieur à juillet 2021 (hors du jeu ADEME utilisé) ou dont l'adresse
DVF est trop différente de l'adresse BAN (Corse notamment : numérotation
DVF fictive de type « 5000 »).

## 5. Dans le CRM

- **Prospection → Acheteurs récents** (`/prospection/acheteurs`) : adresses
  `ACHAT_DVF`, 50 par page, triées par score ; filtres département, mois
  d'achat, étiquette, énergie, score minimum, affectation. Actions : affecter
  les adresses cochées à une vague « courrier adressé » en brouillon ou
  validée, retirer de leur vague, affecter les N premières adresses sans vague
  du filtre. Chaque action est journalisée (`PROSPECTION_ACHETEURS_VAGUE`,
  `PROSPECTION_ACHETEURS_RETIRES`). Une adresse d'une vague distribuée n'est
  jamais déplacée.
- **Fiche de vague** : bloc « Adresses affectées directement (canal 2) »
  (nombre, 50 premières, retrait unitaire ou global, demandes reçues avec le
  code QR de la vague).
- **Export « Adresses (courrier adressé) »** : adresses des rues de la vague
  ET adresses affectées directement, sans doublon, sans les oppositions. Le QR
  code d'une adresse affectée directement porte le code `DVF-<id de la vague>`.

**Attribution du canal** : le simulateur classe aujourd'hui toute demande
portant un code `?z=` en `COURRIER_DPE`. Pour l'attribuer à `ACHETEURS_DVF`,
`resoudreCanal` (`src/lib/prospection/partenaires.ts`) doit reconnaître le
préfixe `DVF-` (`estCodeAcheteurs` dans `dvf.ts`) — modification hors du
périmètre de ce lot, à faire.

## 6. RGPD

- L'adresse d'un logement, rattachable à son occupant, est une **donnée
  personnelle** ; combinée à une date de vente, elle concerne l'acquéreur.
- Base légale envisagée : intérêt légitime (prospection postale), **sous
  réserve du point DVF ci-dessus**, qui peut à lui seul interdire le
  traitement.
- **Information (art. 14 RGPD, données non collectées auprès de la
  personne)** dans le courrier lui-même : identité du responsable, finalité,
  base légale, **sources (DVF publiées par la DGFiP / Etalab et base DPE de
  l'ADEME)**, catégories de données (adresse, date de vente, DPE), durée de
  conservation, droits (accès, effacement, **opposition**), réclamation CNIL.
- **Opposition** : toute demande est saisie dans Prospection → Opposition ;
  l'empreinte de l'adresse écarte l'adresse de tout import et de tout export
  futurs.
- Minimisation : ni nom, ni prix, ni identifiant de mutation ; une adresse
  ne reçoit qu'un courrier par campagne.
- Conservation : supprimer les adresses `ACHAT_DVF` non converties à la fin
  de la campagne (durée à fixer avec le juriste).
- Pas d'appel téléphonique : on ne détient aucun numéro et on n'en cherche
  pas.

## 7. Modèle de courrier « Vous venez d'emménager ? »

À n'utiliser qu'après validation juridique (§ en tête). Éléments entre
crochets à remplir. **Aucun montant n'est pré-rempli.** En-tête aux couleurs
de Groupe FOURIER, jamais d'un organisme public.

> **[LOGO] Groupe FOURIER** — Installateur de pompes à chaleur
> Qualification RGE n° [N°] · SIRET [N°] · [Adresse] · [Téléphone]
>
> Au résident
> [ADRESSE]
> [CP] [COMMUNE]
>
> [Ville], le [date]
>
> **Vous venez d'emménager ? Faites le point sur votre chauffage.**
>
> Madame, Monsieur,
>
> Le diagnostic de performance énergétique de votre maison, publié dans la
> base publique de l'ADEME, indique un chauffage [au fioul / au gaz / au GPL]
> et une étiquette [E / F / G].
>
> Les premiers mois dans une maison sont souvent le moment où l'on décide des
> travaux. Remplacer une chaudière [fioul / gaz] par une pompe à chaleur
> air/eau peut réduire votre consommation d'énergie, et certains foyers
> peuvent bénéficier d'aides (prime Certificats d'économies d'énergie,
> MaPrimeRénov' selon les cas). Leur montant dépend de la composition et des
> revenus de votre foyer : il ne se calcule qu'après vérification de votre avis
> d'imposition.
>
> **Vérifiez en quelques minutes si votre foyer peut en bénéficier :**
> [QR CODE → url_qr de l'export] ou [URL courte] — code **[CODE QR]**,
> ou par téléphone au [N°], du lundi au vendredi, [horaires].
>
> Nous ne vous appellerons pas de notre propre initiative. La visite
> technique et le devis n'engagent à rien, et vous disposez d'un délai de
> rétractation de 14 jours après la signature d'un contrat.
>
> [Signature, nom, fonction] — Groupe FOURIER
>
> ---
> **Vos données personnelles** — Groupe FOURIER, [adresse], responsable du
> traitement, a utilisé l'adresse de ce logement afin de vous adresser ce
> courrier unique de présentation de ses services. Sources : base publique des
> demandes de valeurs foncières (DVF, DGFiP, publiée par Etalab) et base
> publique des diagnostics de performance énergétique (ADEME), sous Licence
> Ouverte. Données utilisées : adresse du logement, date de la vente,
> étiquette et énergie de chauffage du DPE. Nous ne détenons ni votre nom, ni
> votre téléphone, ni le prix de la vente. Base légale : intérêt légitime.
> Cette adresse sera supprimée au plus tard le [date de fin de campagne].
> **Vous pouvez vous opposer à tout nouvel envoi**, sans justification, et
> exercer vos droits d'accès et d'effacement : [e-mail dédié] ou par courrier
> à [adresse]. Réclamation possible auprès de la CNIL (cnil.fr).
>
> *Groupe FOURIER est une entreprise privée. Ce courrier n'émane ni de l'État,
> ni de l'ANAH, ni de France Rénov'. Le service public de la rénovation
> énergétique est joignable sur france-renov.gouv.fr et au 0 808 800 700.*

Liste de contrôle avant impression : validation juridique DVF obtenue ;
aucun montant d'aide chiffré ; pas de « gratuit » ; pas de logo, couleur ou
formule évoquant un organisme public ; bloc RGPD et droit d'opposition
présents ; liste d'opposition à jour avant l'export.
