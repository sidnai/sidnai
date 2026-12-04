# Pipeline des demandes entrantes — de la demande au dossier signé

Ce document décrit le traitement de **toute** demande reçue, quel que soit le
canal (courrier DPE, acheteurs DVF, partenaire, CSE, association,
thermographie, presse locale, parrainage, site). Il s'applique au menu
**Demandes** (`/prospects`) et au tableau de bord **Prospection**.

Principe non négociable : **on ne rappelle que les foyers qui ont demandé à
l'être**. Aucun appel à froid, aucun démarchage téléphonique d'un fichier
d'adresses : les canaux servent à faire venir la demande, jamais à appeler.

```
 Canal (courrier, partenaire, presse…)
        │  lien ou QR code : /eligibilite?z=ZONE | ?p=PARTENAIRE&c=CANAL
        ▼
 Simulateur public ──► verdict CIBLE / A_ETUDIER  + accord de rappel coché
        │                       (HORS_CIBLE : rien n'est enregistré)
        ▼
 Demande NOUVEAU   priorité 0–100   rappel avant = reçue + 48 h ouvrées
        │
        ▼  appel entrant « rappel demandé » (script § 3)
 RAPPELE ──► QUALIFIE (avis d'imposition vérifié) ──► Convertir en dossier
        │                                                   │
        └─► NON_ELIGIBLE / OPPOSITION                       ▼
                                          Dossier client : visite, devis,
                                          signature, 14 jours de rétractation
                                                            │
                                                            ▼
                                                  Demande SIGNE (bilan)
```

## 1. Priorité de rappel

Calculée à la création de la demande par `calculerPriorite`
(`src/lib/prospection/priorite.ts`), sur 100, et affichée sur chaque carte.
La liste des demandes est triée par **priorité décroissante, puis par
ancienneté** (la plus ancienne d'abord, à priorité égale).

| Critère | Poids |
|---|---|
| Profil estimé | Bleu 40 · Jaune 30 · Violet 10 · Rose 5 |
| Chauffage actuel | fioul 30 · GPL/charbon 25 · gaz 18 · électrique 10 · autres 5 |
| Verdict du simulateur | CIBLE 20 · À étudier 10 · Hors cible ⇒ **0** |
| Canal | parrainage +4 · partenaire +3 · autres 0 |

L'ordre des crans est la règle du dirigeant. **Les valeurs sont des
heuristiques de départ** : à recalibrer sur les taux de signature réels
(tableau « Demandes par canal ») dès quelques dizaines de dossiers. Après une
modification des poids :

```bash
set -a; . ./.env; set +a
npx tsx scripts/prospection/recalculer-priorites.mts            # simulation
npx tsx scripts/prospection/recalculer-priorites.mts --ecrire   # application
```

Le bonus de canal (4 points au plus) reste inférieur au plus petit écart entre
deux crans d'un autre critère (5 points) : un contact chaud passe devant à
critères égaux, jamais devant un foyer mieux placé sur un critère métier.

## 2. Délai de rappel : 48 h ouvrées

Le simulateur promet « rappel sous 48 h ouvrées ». L'échéance (`rappelAvant`)
est calculée par `echeanceRappel` : 48 heures comptées sur les seuls jours
ouvrés, en sautant samedis, dimanches et jours fériés nationaux (1er janvier,
lundi de Pâques, 1er et 8 mai, Ascension, lundi de Pentecôte, 14 juillet,
15 août, 1er et 11 novembre, 25 décembre ; Pâques par l'algorithme de
Butcher). Exemples : demande du vendredi 15 h → mardi 15 h ; du samedi → fin
du mardi ; veille du 1er mai un jeudi → mardi suivant.

Limites : les jours fériés propres à l'Alsace-Moselle (Vendredi saint,
26 décembre) ne sont pas comptés ; le calcul suit l'heure locale du serveur
(à régler sur `TZ=Europe/Paris`).

**Retard** : une demande encore au statut **Nouveau** après son échéance porte
le badge rouge « En retard ». Le compteur « en retard » figure en tête de la
liste et, par canal, dans le tableau de bord. Passer la demande en **Rappelé**
dès le premier appel (même sans réponse : noter la tentative dans les notes).

## 3. Script de l'appel — rappel demandé par le foyer

À utiliser uniquement pour une demande reçue (le foyer a coché l'accord de
rappel). Ton : informatif, sans pression, sans promesse de montant.

1. **Se présenter et rappeler la demande.**
   « Bonjour, [prénom] de Groupe FOURIER. Vous avez fait une simulation sur
   notre site [le JJ/MM, via le courrier / le journal / M. X] et demandé à être
   rappelé(e) au sujet d'une pompe à chaleur. Est-ce un bon moment ? »
   Si non : convenir d'un créneau, le noter.
2. **Rappeler qui nous sommes.** Entreprise privée, installateur ; nous ne
   sommes ni l'État, ni l'ANAH, ni France Rénov'. Le service public France
   Rénov' peut aussi vous conseiller (france-renov.gouv.fr, 0 808 800 700).
3. **Vérifier les réponses du simulateur** : propriétaire occupant, maison,
   chauffage actuel et âge de la chaudière, surface approximative, type
   d'émetteurs (radiateurs eau chaude ?).
4. **Expliquer la suite, sans chiffre** : « Le montant des aides dépend de
   votre avis d'imposition et du barème en vigueur. Nous ne pouvons rien vous
   annoncer avant de l'avoir vu. » **Ne jamais annoncer de montant d'aide ni de
   reste à charge au téléphone.**
5. **Proposer la visite technique**, sans engagement, et demander
   de préparer le dernier **avis d'imposition** du foyer (toutes les personnes
   du foyer fiscal) et une facture d'énergie.
6. **Conclure** : rappeler qu'aucune signature n'a lieu sans devis écrit, que
   le foyer peut se faire accompagner, et qu'il peut à tout moment demander à
   ne plus être recontacté (statut **Opposition** : effacement immédiat des
   coordonnées).
7. **Dans le CRM** : statut Rappelé, notes (créneau, remarques).

Si la personne dit ne pas avoir fait de demande ou ne plus vouloir être
appelée : s'excuser, ne pas insister, passer en **Opposition**.

## 4. Vérification de l'avis d'imposition

Le profil affiché sur la demande est **estimé sur déclaration** : il n'engage
rien. Avant toute annonce d'aide :

- l'avis d'imposition est vérifié dans le dossier client (pièce
  `AVIS_IMPOSITION`) : revenu fiscal de référence, nombre de parts / de
  personnes, année de revenus attendue par le barème ;
- le profil (Bleu, Jaune, Violet, Rose) est recalculé dans le dossier avec le
  barème de ressources en vigueur ;
- si le profil réel sort de la cible, la demande passe en **Non éligible**
  (ou le dossier est poursuivi sans les aides réservées aux ménages modestes,
  si le foyer le souhaite, avec un devis honnête sur ce point).

La demande passe en **Qualifié** quand le foyer remplit les conditions
vérifiées (propriétaire occupant, maison, chauffage remplaçable, profil
confirmé sur pièce) et accepte la visite.

## 5. Conversion en dossier

Bouton **Convertir en dossier** sur la carte (droit « opportunity:write ») :
crée le client et l'opportunité, reprend nom, téléphone, e-mail, code postal
et, pour le canal courrier, l'adresse de la rue ciblée (à vérifier). Le lien
« Voir le dossier » apparaît ensuite sur la carte. Une opposition ou une
demande non éligible n'est pas convertible.

Le dossier suit ensuite son propre parcours (visite, dimensionnement, devis,
signature, dossier administratif, installation).

## 6. Signature et délai de rétractation

- Pas de signature lors du premier contact téléphonique ; la signature porte
  sur un devis écrit, remis au foyer.
- Lorsque le contrat est conclu hors établissement (au domicile du client), le
  client dispose d'un **délai de rétractation de 14 jours** (Code de la
  consommation, art. L221-18) : il est mentionné sur le devis et le
  formulaire de rétractation est remis. Aucun paiement ni aucune contrepartie
  ne peut être exigé avant l'expiration d'un délai de 7 jours à compter de la
  conclusion d'un contrat hors établissement (art. L221-10), sauf exceptions
  légales : à faire valider avec les CGV (point bloquant A4,
  `docs/02-points-bloquants.md`).
- La demande passe en **Signé** quand le devis est signé ; si le client se
  rétracte, repasser la demande en **Qualifié** ou **Non éligible** selon le
  cas et le noter.

## 7. Statuts de la demande

| Statut | Signification | Suite |
|---|---|---|
| Nouveau | reçue, pas encore appelée | appeler avant l'échéance (badge « En retard » sinon) |
| Rappelé | premier contact (ou tentative) fait | qualifier |
| Qualifié | conditions vérifiées, avis d'imposition contrôlé | convertir, visite |
| Signé | devis signé | bilan |
| Non éligible | hors cible après vérification | aucun rappel commercial |
| Opposition | refus d'être recontacté | coordonnées effacées immédiatement |

## 8. Bilan par canal

Tableau de bord **Prospection** (`/prospection`) :

- **Demandes par canal** : demandes, qualifiées (Qualifié + Signé), signées,
  taux de qualification (qualifiées ÷ demandes) et retards de rappel ; chaque
  canal renvoie à la liste filtrée ;
- **Partenaires les plus actifs** : les 5 partenaires ayant apporté le plus de
  demandes, avec qualifiées et signées.

La liste **Demandes** se filtre par statut, département, canal et partenaire.
L'export « retours » (bilan de campagne du canal 1) reste disponible.
