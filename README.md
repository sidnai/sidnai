# CRM Rapide Chauffage

Outil de vente terrain pour la vente et l'installation de pompes à chaleur
Air/Eau et Air/Air.

> « Le CRM ne remplace pas le commercial. Il enlève tout ce qui l'empêche de signer. »

Un commercial doit pouvoir, pendant un rendez-vous chez un particulier : créer
le client, renseigner le logement, obtenir son profil d'aides, voir le reste à
charge, dimensionner la PAC, choisir le matériel Bosch, ajouter les options,
éditer un devis, le faire signer, puis transmettre un dossier complet au
back-office — sans aucune ressaisie.

---

## Démarrage

```bash
npm install
cp .env.example .env          # puis renseigner DATABASE_URL, AUTH_SECRET, FILE_ENCRYPTION_KEY
npx prisma migrate deploy
npm run db:seed
npm run dev
```

Générer les secrets :

```bash
openssl rand -base64 48   # AUTH_SECRET
openssl rand -base64 32   # FILE_ENCRYPTION_KEY
```

Comptes créés par le seed (mot de passe commun `RapideChauffage2026!`, à changer) :

| Rôle | Adresse |
|---|---|
| Commercial terrain | `commercial@rapide-chauffage.fr` |
| Administrateur | `admin@rapide-chauffage.fr` |
| Back-office | `backoffice@rapide-chauffage.fr` |
| Référent technique | `technique@rapide-chauffage.fr` |

Un dossier de démonstration : `npx tsx scripts/demo.mts`

## Commandes

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` / `npm start` | Production |
| `npm test` | 118 tests métier |
| `npm run typecheck` | Vérification TypeScript |
| `npm run db:migrate` | Migration en développement |
| `npm run db:seed` | Données de référence |

---

## Avant toute mise en production

Le cahier des charges laisse volontairement plusieurs données non définies.
**Aucune n'a été inventée** : la structure existe, la valeur est vide, et
l'écran d'accueil de l'administration (`/admin`) liste précisément ce qui reste
à renseigner.

Les quatre points bloquants identifiés par le cahier des charges lui-même :

1. **Barème CEE** — opérateur, campagne et preuve du barème.
2. **Garantie commerciale 10 ans** — contrat exact ; le texte reste inactif.
3. **Méthode de dimensionnement Air/Eau** — table Tbase et coefficients validés
   par le référent technique.
4. **Mentions légales du devis** — CGV, droit de rétractation, taux de TVA.

Détail complet : [`docs/02-points-bloquants.md`](docs/02-points-bloquants.md).

---

## Principes de conception

**Ne rien inventer.** Aucune référence Bosch, aucune puissance, aucun montant
d'aide, aucun seuil, aucun tarif, aucune garantie n'est généré par l'outil. Une
donnée non fournie déclenche « PARAMÉTRAGE / VALIDATION REQUIS ». Un
dimensionnement non fiable déclenche « VALIDATION TECHNIQUE REQUISE » et ne
propose aucune machine.

**Aides publiques ≠ remise commerciale.** Le « Bonus écologique » est une remise
interne de l'entreprise. Il s'affiche toujours « Remise commerciale - Bonus
écologique », et l'administration refuse un libellé qui omettrait cette mention.

**L'argent est en centimes entiers.** Aucun flottant n'entre dans un calcul
financier.

**Un devis émis est figé.** Il embarque un snapshot complet de ses prix, aides,
références, textes et conditions. Modifier un tarif demain ne change pas un
devis établi aujourd'hui.

**Vente et administratif sont deux phases distinctes.** Aucune pièce
administrative n'est demandée avant l'accord du client.

**Mobile d'abord.** Gros boutons, très peu de saisie, listes déroulantes et
boutons Oui/Non, aucune ressaisie d'une donnée déjà connue.

---

## Identité visuelle

Les couleurs de l'application et des documents sont celles du logo :
rouge `#E73E1E`, bleu `#525AA1`. Le logo apparaît sur l'écran de connexion,
dans l'en-tête (icône seule sur mobile), sur le devis, la note de
dimensionnement et le rapport de visite, ainsi qu'en favicon et en icône
d'écran d'accueil iOS.

Pour changer le logo des PDF : remplacer `public/logo-devis.png`, ou pointer
le paramètre `COMPANY_LOGO_PATH` vers un autre fichier depuis l'administration.

---

## Documentation

| Document | Contenu |
|---|---|
| [`docs/01-matrice-exigences.md`](docs/01-matrice-exigences.md) | Exigence → implémentation → donnée disponible → donnée à valider |
| [`docs/02-points-bloquants.md`](docs/02-points-bloquants.md) | Points bloquants, contradictions relevées, arbitrages |
| [`docs/03-architecture.md`](docs/03-architecture.md) | Stack, modèle de données, sécurité, mode hors connexion |
| [`docs/prospection/canal-1-ciblage-dpe.md`](docs/prospection/canal-1-ciblage-dpe.md) | Prospection : ciblage des rues par open data DPE × revenus INSEE, courriers, conformité |

---

## Ce que l'outil ne fait pas

Aucun financement, crédit, mensualité ni simulateur bancaire. Aucun calcul
d'économies d'énergie destiné à convaincre le client. Aucune comptabilité,
gestion RH, marketing automation ou ERP. Aucune gamme Bosch en dehors de
Compress 3800i AW, Climate 3000i et Climate 5000 M.
