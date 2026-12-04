# Canaux 3 à 7 : apporteurs, prescripteurs et parrainage

> Document de travail. Les points juridiques ci-dessous sont des **repères à faire valider par un juriste** avant tout lancement ; ils ne constituent pas un avis juridique.

## Principe commun

1. **Le partenaire informe lui-même ses contacts** : fiche remise en main propre, affiche, mention dans sa newsletter, webinaire, lien sur son site.
2. **Le foyer fait lui-même la démarche** : il scanne le QR code ou ouvre le lien `<base>/eligibilite?p=CODE` et remplit le simulateur. Il laisse ses coordonnées s’il le souhaite (case de consentement cochée).
3. **Le CRM ne reçoit jamais de fichier de contacts du partenaire.** Aucun démarchage téléphonique ni à domicile à partir des contacts du partenaire.
4. Groupe FOURIER reste **clairement identifié** comme l’entreprise qui rappelle (pas de marque blanche). La page affiche « En partenariat avec <nom> » et précise que le partenaire ne reçoit pas les coordonnées.
5. Le partenaire ne voit que des **statistiques agrégées** (demandes, qualifiées, signées), jamais l’identité des foyers. Le texte de consentement mentionne Groupe FOURIER seul ; il ne prévoit aucune transmission au partenaire.
6. **Aucune commission sans convention écrite.** Le CRM affiche un avertissement sur la fiche tant que la date de signature n’est pas renseignée.

### Outils du CRM

| Écran | Rôle |
|---|---|
| `/partenaires` | Liste par type, avec demandes, qualifiées (signées comprises) et signées |
| `/partenaires/nouveau` | Création d’un partenaire ; création d’un code de parrainage pour un client signé |
| `/partenaires/<id>` | Coordonnées, convention (date et conditions en texte libre), activation, lien, QR code, kit PDF |
| `/api/partenaires/<id>/kit` | Kit partenaire PDF d’une page A4 |
| `/eligibilite?p=CODE` | Simulateur avec bandeau partenaire |
| `/thermographie` | Demande d’image thermique (canal 7) |

- Le code partenaire fait 6 caractères, tirés d’un alphabet sans caractères ambigus (ni 0, O, 1, I ni L) ; son unicité est vérifiée en base.
- La base du lien vient du paramètre `PROSPECTION_URL_BASE` ; à défaut, origine du serveur + `/eligibilite`.
- Le canal de la demande est déduit : champ imposé par la page, **limité à une liste blanche** (`PRESSE` via `?c=PRESSE` depuis le widget, `THERMOGRAPHIE` sur /thermographie — toute autre valeur est ignorée côté serveur, ce qui empêche de s’attribuer `PARRAINAGE` et son bonus de priorité), sinon type du partenaire actif (client parrain → `PARRAINAGE`, CSE → `CSE`, association → `ASSOCIATION`, presse → `PRESSE`, collectivité et autres → `PARTENAIRE` — il n’existe pas de canal « collectivité »), sinon `COURRIER_DPE` si un code zone est présent, sinon `SITE`.
- Sur les pages publiques, le bandeau ne nomme le partenaire que si son kit l’autorise : jamais un client parrain, jamais une collectivité (« Information relayée localement »).
- Un partenaire **désactivé** : son lien affiche encore le simulateur, mais sans bandeau, et les nouvelles demandes ne lui sont plus rattachées.
- Toute création, modification, activation ou désactivation, et chaque export de kit, est journalisée (`audit`).

### Interdits du kit et des pages

- Ni « gratuit », ni « 1 € », ni montant d’aide.
- Ni logo ni mention laissant croire à un organisme public ou à un partenariat public. Pour un partenaire de type collectivité, le kit n’imprime pas son nom.
- Le nom d’un client parrain n’apparaît ni sur la page publique ni sur le kit (le lien peut circuler).

---

## ③ Distributeurs de fioul

- **Cible** : foyers chauffés au fioul, clients du distributeur.
- **Mode opératoire** : le distributeur glisse la fiche avec la facture ou le bon de livraison, ou l’affiche en agence. Aucun échange de fichier clients.
- **Kit** : « Vous vous chauffez au fioul ? » + QR code + lien + déroulé de la démarche.
- **Convention** : convention d’apport d’affaires (modèle ci-dessous). Rémunération éventuelle uniquement si elle est écrite dans la convention.
- **Conformité** : le distributeur ne transmet aucune donnée de ses clients (aucune base légale identifiée pour une transmission à des fins de prospection d’un tiers sans consentement préalable). C’est lui qui informe ; le foyer décide.

## ④ Ramoneurs et chauffagistes d’entretien

- **Cible** : foyers dont la chaudière est ancienne, rencontrés lors du ramonage ou de l’entretien annuel.
- **Mode opératoire** : remise de la fiche en fin d’intervention, sans pression ni prise de rendez-vous au nom de Groupe FOURIER. Le professionnel reste neutre sur l’état de l’installation : il n’affirme pas qu’un remplacement est obligatoire.
- **Kit** : « Votre chaudière a plus de 15 ans ? ».
- **Convention** : convention d’apport d’affaires. Vérifier l’absence de conflit avec ses propres engagements commerciaux (fabricants, contrats d’entretien).
- **Conformité** : pas de transmission de liste de clients ; pas de discours alarmiste sur la sécurité de l’appareil pour inciter au remplacement.

## ⑤ CSE d’entreprises

- **Cible** : salariés propriétaires d’une maison.
- **Mode opératoire** : le CSE publie l’information (intranet, affichage, newsletter) ou organise un webinaire d’information animé par Groupe FOURIER. Les salariés intéressés passent par le lien.
- **Kit** : « Information proposée par votre CSE : faites étudier votre projet de pompe à chaleur ». Le kit ne présente pas l’offre comme un avantage salarié ; ne pas annoncer de remise qui n’aurait pas été décidée et écrite.
- **Convention** : convention de partenariat avec le CSE ; toute remise salariés doit y figurer explicitement (aucune n’est prévue par défaut).
- **Conformité** : le CSE ne transmet aucune liste de salariés ; aucune sollicitation sur le lieu de travail en dehors du cadre convenu avec le CSE.

## ⑥ Associations de retraités et services d’aide à domicile

- **Cible** : personnes âgées propriétaires, souvent isolées.
- **Mode opératoire** : information **sobre** (fiche, réunion d’information collective), jamais de visite à domicile à l’initiative de Groupe FOURIER. La personne fait la démarche elle-même, ou avec un proche.
- **Kit** : ton informatif ; mention « Aucune signature lors d’un premier rendez-vous ; délai de rétractation de 14 jours » ; invitation à se faire accompagner par un proche.
- **ENGAGEMENT de l’entreprise** : « Aucune signature lors d’un premier rendez-vous » n’est pas une formule de style, c’est un engagement pris par Groupe FOURIER envers ces publics, imprimé sur le kit. Il s’impose à chaque commercial et doit être **fait respecter** : consigne écrite aux équipes, contrôle par la direction commerciale (date du premier rendez-vous et date de signature d’un dossier issu du canal Association jamais identiques), et tout manquement traité comme une faute. Si l’entreprise ne peut pas le tenir, la mention doit être retirée du kit avant toute diffusion.
- **Convention** : convention avec l’association ; s’interroger sur l’opportunité même d’une commission (risque d’image et de conflit d’intérêts pour une structure d’aide à domicile). Recommandation : pas de rémunération à l’acte pour ce canal, à arbitrer avec le juriste.
- **Conformité — vigilance renforcée** :
  - prudence face à la **vulnérabilité** et au risque d’**abus de faiblesse** (Code de la consommation, art. L. 121-8 et suivants : à faire vérifier) ;
  - aucun rendez-vous sans que la personne l’ait demandé ; proposer la présence d’un proche ;
  - rappeler le délai de rétractation de 14 jours pour tout contrat hors établissement ;
  - les intervenants à domicile de l’association ne doivent jamais recommander l’entreprise lors de leurs interventions individuelles.

## ⑦ Thermographie sur demande

- **Cible** : foyers qui veulent visualiser les pertes de chaleur de leur façade.
- **Mode opératoire** : page `/thermographie`. **Rien n’est photographié sans demande** de l’occupant ; seule la façade du demandeur est concernée, à une date convenue lors du rappel. Les conditions de la prestation sont précisées au rappel ; aucune gratuité n’est promise.
- **Kit** : pas de kit spécifique ; le lien `/thermographie` peut être relayé par un partenaire (`/thermographie?p=CODE`).
- **Conformité RGPD** : une image thermique d’un logement identifiable est une donnée personnelle. Ne jamais réaliser de campagne de thermographie de rue ; cadrer les prises de vue pour ne pas capter les logements voisins ni des personnes ; durée de conservation définie ; image remise au demandeur et effaçable sur demande ; mention dans le registre des traitements.

## Parrainage client

- **Cible** : proches des clients signés (dossier au statut SIGNE ou plus avancé).
- **Mode opératoire** : depuis `/partenaires/nouveau`, rechercher le client et créer son code. Le client transmet lui-même son lien. La page publique affiche « Sur recommandation d’un client de Groupe FOURIER », sans le nom du parrain.
- **Convention** : règlement de parrainage écrit, remis au client, avant toute récompense. Aucun montant n’est fixé dans le CRM.
- **Conformité** : le parrain ne transmet pas les coordonnées de ses proches à Groupe FOURIER ; c’est le proche qui fait la démarche.

---

## Repères juridiques (à valider par un juriste)

- **Loi n° 2020-901 du 24 juillet 2020** visant à encadrer le démarchage téléphonique et à lutter contre les appels frauduleux : interdiction du démarchage téléphonique pour la rénovation énergétique, encadrement des appels. Ici, Groupe FOURIER ne rappelle que les foyers qui l’ont expressément demandé.
- **Loi n° 2025-594 du 30 juin 2025** contre toutes les fraudes aux aides publiques : renforcement des interdictions de démarchage dans la rénovation énergétique et des contrôles. Vérifier avec le juriste son application exacte aux apporteurs d’affaires et aux contenus des kits.
- **RGPD** : pas de transmission de fichiers clients du partenaire sans base légale ; consentement recueilli par Groupe FOURIER, texte archivé avec chaque demande ; information du foyer que le partenaire ne reçoit que des statistiques agrégées.
- **Code de la consommation** : abus de faiblesse, contrats hors établissement et délai de rétractation de 14 jours.
- **Communication** : aucune confusion avec un organisme public ni promesse de gratuité ou de montant d’aide.

---

## Modèle de convention d’apport d’affaires (à trous)

> Modèle de travail à faire relire par un juriste. Aucun montant n’est proposé : les conditions financières éventuelles sont à négocier et à écrire par les parties.

**CONVENTION D’APPORT D’AFFAIRES**

Entre :

- **Groupe FOURIER**, [forme juridique], au capital de [_____] €, immatriculée au RCS de [_____] sous le numéro [_____], SIRET [_____], dont le siège est situé [_____], représentée par [_____], en qualité de [_____], ci-après « l’Entreprise » ;

et

- **[Nom du partenaire]**, [forme juridique / association], SIRET ou n° RNA [_____], dont le siège est situé [_____], représenté(e) par [_____], en qualité de [_____], ci-après « le Partenaire ».

**Article 1 — Objet.** Le Partenaire informe ses propres contacts de l’existence du service d’étude de remplacement de chauffage proposé par l’Entreprise, au moyen des supports remis par l’Entreprise (kit partenaire, lien et QR code portant le code [_____]).

**Article 2 — Ce que le Partenaire ne fait pas.** Le Partenaire ne transmet à l’Entreprise aucune donnée personnelle de ses contacts (ni liste, ni fichier, ni coordonnées). Il ne prend aucun rendez-vous au nom de l’Entreprise, ne présente pas l’Entreprise comme un organisme public, ne promet ni gratuité ni montant d’aide, et ne démarche pas par téléphone.

**Article 3 — Démarche du foyer.** Seul le foyer intéressé contacte l’Entreprise, via le lien ou le QR code. L’Entreprise est seule responsable du traitement des données qu’il lui confie.

**Article 4 — Information du Partenaire.** L’Entreprise communique au Partenaire, à la périodicité [_____], des statistiques agrégées : nombre de demandes, de demandes qualifiées et de contrats signés rattachés à son code. Aucune donnée nominative n’est communiquée.

**Article 5 — Conditions financières.** [Aucune rémunération] / [Rémunération de [_____] par [_____], due à la condition suivante : [_____] ; exigible après [_____] ; payable sur facture du Partenaire]. Aucune somme n’est due en l’absence de la présente convention signée.

**Article 6 — Supports.** Le Partenaire n’utilise que les supports fournis ou validés par écrit par l’Entreprise. Toute modification doit être validée par l’Entreprise.

**Article 7 — Public fragile** (le cas échéant). Le Partenaire s’abstient de toute recommandation individuelle auprès de personnes vulnérables ; l’information est collective et sobre. L’Entreprise s’engage à ne faire signer aucun contrat lors d’un premier rendez-vous et rappelle le délai de rétractation de 14 jours.

**Article 8 — Durée et résiliation.** Convention conclue pour [_____] à compter du [_____], renouvelable [_____]. Résiliable par chaque partie avec un préavis de [_____] par [lettre recommandée / courriel avec accusé de réception]. À la résiliation, le code est désactivé.

**Article 9 — Conformité.** Chaque partie respecte la réglementation applicable, notamment la loi n° 2020-901 du 24 juillet 2020, la loi n° 2025-594 du 30 juin 2025, le RGPD et le Code de la consommation.

**Article 10 — Litiges.** [_____].

Fait à [_____], le [_____], en deux exemplaires.

| Pour l’Entreprise | Pour le Partenaire |
|---|---|
| [Nom, qualité, signature] | [Nom, qualité, signature] |

## Règle de priorité du canal

Le canal d'une demande est choisi dans cet ordre : la page publique qui le fixe
(seulement `/thermographie` et le widget presse, liste blanche vérifiée côté
serveur), puis le type du partenaire (`?p=`), puis le code zone du courrier
(`?z=`), sinon « Site ». Une demande faite sur `/thermographie?p=CODE` compte
donc en Thermographie, mais garde le partenaire : ses statistiques et sa
commission restent rattachées à ce partenaire.
