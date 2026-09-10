# Points bloquants et arbitrages

Ce document sépare ce qui **empêche une mise en production** de ce qui a été
rendu paramétrable pour ne pas retarder la construction.

---

## A. Points réellement bloquants — validation demandée

Ces quatre points sont ceux que le cahier des charges lui-même qualifie de
BLOQUANTS (§20). Ils sont susceptibles de produire un mauvais prix, une
mauvaise aide, une mauvaise référence ou un engagement contractuel erroné.

### A1. Barème CEE — montant contractuel

**Le problème.** Le cahier des charges donne 8 650 € / 4 780 € avec une décote de
1 500 € sous 90 m², mais signale lui-même (ALERTE 3) que les devis existants
montrent d'autres montants : **4 783 €** sur un dossier Air/Eau et **607,62 €**
sur un dossier Air/Air. Le montant en euros d'une prime CEE dépend du contrat
avec l'obligé ou le délégataire, pas de la seule fiche BAR-TH-171.

**Ce que fait l'outil.** Le barème est implémenté tel que communiqué, mais il
est stocké avec des champs `operator` et `campaign` **vides**. La console
d'administration signale ce barème comme non contractualisé, et l'écran des
aides affiche une alerte tant que l'opérateur n'est pas renseigné.

**Ce qu'il me faut de votre part.** L'identité de l'obligé/délégataire, la
campagne active et la preuve du barème. Sans cela, le CEE affiché sur un devis
n'engage rien.

### A2. Garantie commerciale 10 ans

**Le problème.** La garantie 10 ans est une règle commerciale. Elle n'est pas
justifiée par les brochures Bosch fournies comme une garantie constructeur
(ALERTE 2).

**Ce que fait l'outil.** Le texte `GARANTIE_COMMERCIALE_10_ANS` existe,
**inactif**, avec le marqueur « validation contractuelle requise ». Il
n'apparaît sur aucun devis. Un paramètre `WARRANTY_10Y_ENABLED` (à `false`)
commande son affichage. L'administration refuse d'activer le texte tant que la
validation n'est pas cochée. Nulle part le CRM n'écrit « garantie Bosch 10 ans ».

**Ce qu'il me faut.** Le contrat : périmètre, pièces, main-d'œuvre,
déplacement, exclusions, obligation d'entretien, articulation avec la garantie
constructeur.

### A3. Méthode de dimensionnement Air/Eau

**Le problème.** La fiche BAR-TH-171 impose une note de dimensionnement calculée
à Tbase. Le cahier des charges décrit la méthode (volume × coefficient × ΔT)
mais **ne fournit ni les coefficients d'isolation ni la table Tbase**. Il
interdit par ailleurs explicitement d'utiliser les valeurs H1 = -9 °C /
H2 = -6 °C / H3 = -3 °C d'un guide commercial comme Tbase réglementaire (§10).

**Ce que fait l'outil.** Les 10 lignes de coefficients et la table Tbase Air/Eau
sont créées **vides et non validées**. Le moteur refuse alors de calculer et
affiche « PARAMÉTRAGE / VALIDATION REQUIS » — il ne choisit aucune valeur par
défaut et ne propose aucune machine. Les zones H1/H2/H3 sont bien présentes
mais marquées `allowedForAirWater: false` : elles ne servent qu'au
pré-dimensionnement Air/Air.

**Ce qu'il me faut.** La table Tbase validée par votre référent technique, les
coefficients G, et le nom du professionnel habilité à signer les notes.

### A4. Mentions légales du devis, TVA, droit de rétractation

**Ce que fait l'outil.** Les textes `CGV` et `MENTIONS_LEGALES_DEVIS` existent,
inactifs, marqués « validation contractuelle requise ». Le paramètre
`VAT_RATE_BPS` est vide : le devis mentionne alors explicitement « Taux de TVA
applicable : PARAMÉTRAGE / VALIDATION REQUIS » plutôt que d'afficher un taux
inventé.

---

## B. Contradictions relevées et arbitrages retenus

### B1. Validité 25 jours vs remise 28 jours

Le cahier des charges le signale (ALERTE 5) : le Bonus écologique peut survivre
trois jours à un devis expiré. **Décision conservée telle que demandée** : deux
durées distinctes, deux dates affichées séparément sur l'écran comme sur le PDF,
et une alerte informative dans le CRM. Les deux durées sont paramétrables si
vous décidez de les aligner.

### B2. Ballon thermodynamique — formulation

Le guide ANAH 2026 prévoit encore une aide pour le chauffe-eau thermodynamique
(1 200 / 800 / 400 €). La V1 choisit de ne pas l'intégrer. **Le CRM n'écrit
jamais « il n'existe plus d'aide »** : il affiche « Aucune aide ballon
thermodynamique n'est intégrée à cette offre / à ce calcul ». Un test
automatisé vérifie précisément cette formulation.

### B3. Mono-split Air/Air — rattachement tarif ↔ référence

Le cahier des charges tarife « 1 split 3,5 kW » et « 1 split 5 kW », et liste
par ailleurs quatre références Climate 3000i (2,8 / 3,6 / 5,3 / 7,0 kW en
froid). Le rattachement de « 3,5 kW » au **CL3000i-Set 35 E** et de « 5 kW » au
**CL3000i-Set 53 E** est une déduction, pas une donnée fournie.

**Arbitrage.** Le rattachement est seedé pour que l'outil fonctionne, mais
chaque règle tarifaire porte la mention « RÈGLE MÉTIER À CONFIRMER par
l'administrateur », visible dans la console et sur l'écran de sélection. Les
Set 26 E et Set 70 E n'ont **aucun tarif** : ils ne peuvent pas être chiffrés
automatiquement, comme l'exige le cahier des charges.

*Point à confirmer :* ce rattachement est-il correct ?

### B4. Unités intérieures multi-split absentes du catalogue

La règle « 2 à 5 splits → Climate 5000 M + unités intérieures compatibles » est
donnée, mais **aucune référence d'unité intérieure n'est fournie**. Le moteur
sélectionne donc bien le groupe extérieur, puis signale
« PARAMÉTRAGE / VALIDATION REQUIS » sur les unités intérieures et bloque le
chiffrage 2 à 5 splits.

*Conséquence concrète :* la vente Air/Air multi-split n'est pas opérationnelle
tant que ces références ne sont pas saisies au catalogue.

### B5. Entretien annuel — place dans le prix

L'entretien à 179 € est une prestation annuelle déclenchée à partir de la 4e
année. L'inclure dans le prix du projet fausserait le reste à charge présenté au
client. **Arbitrage :** il est affiché comme un service distinct, hors total
projet, via la condition `excludedFromProjectTotal`. Ce comportement est
paramétrable si vous préférez l'inclure.

### B6. Puissance disponible vs puissance nominale

Le cahier des charges est explicite (§9.3) : la puissance proposée doit être
comparée à la puissance **réellement fournie** par la machine aux conditions de
Tbase et de température de départ, pas à la puissance nominale du nom du modèle.
Ces données ne sont pas dans le document fourni.

**Arbitrage.** Le modèle `ProductPerformancePoint` permet de les saisir, avec
source documentaire obligatoire. Tant qu'aucun point n'est renseigné, le moteur
compare à la puissance nominale **et le dit explicitement** : le résultat passe
en « VALIDATION TECHNIQUE REQUISE » et la note PDF porte la mention.

---

## C. Décisions prises sans vous solliciter

Conformément à votre consigne, ces points ont été rendus paramétrables plutôt
que bloquants :

| Point | Décision | Paramètre |
|---|---|---|
| Marge de sécurité Air/Eau | Aucune marge (0 %) — le document n'en définit pas | `AIR_EAU_SAFETY_MARGIN_BPS` |
| Marge Air/Air | +20 %, comme indiqué | `AIR_AIR_MARGIN_BPS` |
| Température de consigne | Saisie à chaque dimensionnement, pas de valeur par défaut | `INDOOR_SETPOINT_DEFAULT_C` |
| Délai d'installation | J+7 à J+10, toujours présenté comme prévisionnel | `INSTALL_LEAD_DAYS_MIN` / `MAX` |
| Plafond espèces | 1 000 €, à confirmer dans les CGV | `CASH_PAYMENT_LIMIT_CENTS` |
| Cloisonnement par commercial | Activé | `ENFORCE_OWNER_SCOPE` |
| Étas 35 °C / 55 °C sur la note | Mention « à renseigner » plutôt qu'une valeur inventée | catalogue produits |
