# Architecture

## Stack retenue et pourquoi

| Choix | Raison |
|---|---|
| **Next.js 15 (App Router) + React 19 + TypeScript** | Une seule application pour le mobile, la tablette et le poste fixe. Le rendu serveur garantit que le prix affiché vient toujours du moteur métier, jamais d'un calcul refait dans le navigateur. Installable en PWA sur l'écran d'accueil de l'iPhone. |
| **PostgreSQL + Prisma** | Données relationnelles et transactionnelles : un devis, ses lignes, sa signature et son audit doivent être cohérents ou ne pas exister. Les migrations versionnées évitent les dérives de schéma. |
| **Tailwind CSS v4** | Système de design tenu dans un seul fichier, cibles tactiles et contrastes maîtrisés, aucun poids d'exécution. |
| **@react-pdf/renderer** | Génération PDF déterministe côté serveur, sans navigateur headless : démarrage rapide, pas de dépendance système, déployable sur n'importe quel hébergeur. Un même snapshot produit toujours le même document. |
| **Sessions maison (`jose` + scrypt)** | Pas de dépendance à un fournisseur d'identité externe pour des données fiscales. Jeton signé **et** session révocable en base : un jeton volé ne suffit pas. |
| **Vitest** | Les moteurs métier sont des fonctions pures : les tests s'exécutent en une seconde, sans base de données. |

Ce qui a été écarté : pas de microservices, pas de file de messages, pas de
navigateur headless pour les PDF, pas d'ORM maison. La V1 doit être solide et
compréhensible avant d'être distribuée.

---

## Principe structurant : des moteurs purs

```
  Écrans  ─────►  Services serveur  ─────►  Moteurs métier (fonctions pures)
 (React)          (chargent les             (aucune connaissance de la base,
                   barèmes actifs)           du réseau ni de React)
                        │
                        ▼
                   PostgreSQL
              (barèmes datés et versionnés)
```

Les moteurs (`src/lib/engines/`) reçoivent un **snapshot** de barème et
renvoient un résultat reproductible. Trois conséquences directes :

1. **Testabilité.** 118 tests couvrent les règles critiques sans base de données.
2. **Versionnage.** Un devis émis rejoue exactement le même calcul, même si
   l'administrateur modifie les barèmes le lendemain.
3. **Un seul chemin de calcul.** Les écrans Solution, Prix, Devis et Signature
   appellent tous `calculerDevis()` : ils ne peuvent pas diverger.

---

## Arborescence

```
prisma/
  schema.prisma          Modèle de données complet
  seed.ts                Données de référence (uniquement le cahier des charges)
  migrations/

src/
  lib/
    money.ts             Centimes entiers, aucun flottant
    geo.ts               Département et zone IDF déduits du code postal
    parcours.ts          Étapes du parcours commercial
    categories.ts        Libellés partagés serveur/client

    engines/             MOTEURS PURS — le cœur métier
      types.ts           Types de snapshot et système d'alertes
      aids.ts            Profil de ressources, MaPrimeRénov', CEE
      pricing.ts         Prix de base et options
      financial.ts       Bloc financier, remise commerciale, échéances
      sizing-common.ts   Résolution Tbase et coefficients
      sizing-air-water.ts
      sizing-air-air.ts
      quote-checks.ts    Contrôles avant signature

    server/              Accès aux données et orchestration
      snapshots.ts       Chargement des barèmes ACTIFS à une date
      settings.ts        Paramètres administrables typés
      devis.ts           Construction et versionnage des devis
      dimensionnement.ts Orchestration des moteurs de sizing
      opportunites.ts    Accès aux dossiers, cloisonnement
      storage.ts         Stockage chiffré AES-256-GCM
      audit.ts           Journalisation
      apres-vente.ts     Rappels d'entretien
      sync.ts            Réception idempotente des opérations différées

    auth/                session.ts · password.ts · rbac.ts
    pdf/                 devis.tsx · note-dimensionnement.tsx · rapport-visite.tsx
    offline/             file-attente.ts

  app/
    connexion/
    (app)/               Espace authentifié
      page.tsx           Tableau de bord
      opportunites/[id]/ client · logement · aides · dimensionnement ·
                         solution · prix · devis · signature ·
                         visite · documents · dossier
      admin/             tarifs · aides · dimensionnement · produits ·
                         textes · parametres · journal
    api/
      devis/[versionId]/pdf
      note-dimensionnement/[sizingId]/pdf
      dossier/[id]/pdf
      fichiers/[type]/[id]        Service de fichiers protégé

  components/            Interface, en français, sans jargon
tests/                   9 fichiers, 118 tests
docs/
```

---

## Identité visuelle

Les couleurs de l'interface et des documents sont dérivées du logo fourni :

| Rôle | Valeur | Usage |
|---|---|---|
| Rouge de marque | `#E73E1E` | Appels à l'action, bloc « reste à charge » |
| Bleu de marque | `#525AA1` | Accents, couleur de thème PWA |
| Encre | `#131634` → `#F3F4FA` | Neutres, teintés du bleu de marque pour rester cohérents |

Les fichiers sont dérivés une seule fois du logo source, puis versionnés :

| Fichier | Usage |
|---|---|
| `public/logo-rapide-chauffage.png` | Logo horizontal détouré — en-tête (à partir de 640 px) et écran de connexion |
| `public/icone-rapide-chauffage.png` | Icône seule détourée — en-tête sur mobile |
| `public/logo-devis.png` | Version sur fond blanc, embarquée dans les trois PDF |
| `public/icone-192.png`, `public/icone-512.png` | Icônes PWA « maskable », marge de 20 % pour survivre au rognage |
| `src/app/icon.png`, `src/app/apple-icon.png` | Favicon et icône d'écran d'accueil iOS (fond blanc, iOS ne gère pas la transparence) |

Le chemin du logo des PDF est le paramètre `COMPANY_LOGO_PATH` : le remplacer
suffit à changer l'en-tête des documents, sans développement.

### Contrainte typographique des PDF

Les polices standard du PDF utilisent l'encodage WinAnsi. Un caractère absent
de cet encodage n'est pas seulement invisible : il fausse la mesure de la
ligne et fait se chevaucher les textes. C'est notamment le cas de l'espace
fine insécable que produit le formatage monétaire français, du signe moins
mathématique et de la lettre Δ.

`src/lib/pdf/texte.ts` assainit donc **toutes** les chaînes juste avant le
rendu — y compris les commentaires libres saisis par le commercial, qui
peuvent contenir n'importe quel caractère.

---

## Modèle de données

Entités principales et relations :

```
User ──< Session
User ──< Customer ──1 Household
              │
              └──< Property ──1 ElectricalInstallation
                        │
Customer ──< Opportunity ──1 TechnicalVisit ──< Room
                  │                        └──< Photo
                  ├──< AidCalculation
                  ├──< SizingCalculation ──< SizingResult
                  ├──< Quote ──< QuoteVersion ──< QuoteLine
                  │                      └──1 Signature
                  ├──< Document
                  ├──< Task
                  ├──1 Installation ──< MaintenanceReminder
                  └──< OpportunityStatusHistory

Product ──< ProductCompatibility
        └──< ProductPerformancePoint

Barèmes administrables et versionnés :
  PriceRule · Discount · AidScheme ──< AidThreshold / AidAmount
  ClimateBaseTemperature · SizingCoefficient · Setting · TextTemplate

Traçabilité : AuditLog · SyncOperation
```

### Trois règles transverses

1. **Tout montant est un entier de centimes** (`Int`). Aucun flottant n'entre
   dans un calcul financier. `src/lib/money.ts` rejette une valeur non entière
   plutôt que de l'arrondir silencieusement.

2. **Tout barème est versionné** : `validFrom`, `validUntil`, `active`,
   `version`. Modifier un tarif **clôture** l'ancienne version et en crée une
   nouvelle ; l'historique reste consultable.

3. **Toute version de devis embarque son snapshot**. Le PDF est rendu depuis ce
   snapshot, jamais depuis les barèmes courants.

---

## Sécurité

| Mesure | Mise en œuvre |
|---|---|
| Mots de passe | scrypt (N = 32768), sel aléatoire, paramètres stockés avec l'empreinte |
| Sessions | Jeton signé HS256 en cookie `httpOnly` + enregistrement révocable en base ; seule l'empreinte SHA-256 du jeton est stockée |
| Rôles | Quatre rôles, matrice de permissions explicite ; le commercial n'accède à aucun écran d'administration |
| Cloisonnement | Un commercial ne voit que ses dossiers quand `ENFORCE_OWNER_SCOPE` est actif — appliqué dans **toutes** les requêtes, y compris les routes de fichiers |
| Documents sensibles | Chiffrement AES-256-GCM au repos, noms de fichiers opaques, **jamais de bucket public** |
| Accès aux fichiers | Route authentifiée qui revérifie les droits, journalise l'accès et interdit la mise en cache |
| Journalisation | Chaque modification de barème, tarif ou texte est tracée : avant, après, auteur, date, motif |
| Données personnelles | Le revenu fiscal de référence n'est jamais recopié dans le journal d'audit |
| En-têtes HTTP | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` |

---

## Mode hors connexion — périmètre exact de la V1

**Disponible :**
- le brouillon du rendez-vous survit à une coupure réseau, un rechargement ou
  la fermeture de l'application ;
- les opérations faites hors connexion sont mises en file d'attente et rejouées
  au retour du réseau, dans l'ordre ;
- chaque opération porte un identifiant client unique, enregistré côté serveur
  dans `SyncOperation` : **rejouer une opération ne crée jamais de doublon** ;
- une opération qui échoue de façon répétée est conservée et signalée, jamais
  perdue silencieusement.

**Non disponible en V1, mais l'architecture le permet :**
- consultation hors connexion d'un dossier jamais ouvert sur l'appareil ;
- synchronisation différée des photos volumineuses (elles requièrent le réseau) ;
- résolution de conflits multi-appareils sur un même dossier.

---

## Place de l'IA

Le schéma prévoit `TechnicalVisit.aiSummary` : une assistance à la rédaction du
compte rendu de visite, **toujours éditable et jamais source de vérité**.

L'IA ne décide d'aucun montant, d'aucune référence, d'aucune éligibilité,
d'aucune compatibilité ni d'aucune règle contractuelle. Tous les calculs
financiers passent par des fonctions déterministes testées. Une donnée absente
donne « non renseignée » ou « validation requise », jamais une approximation.
