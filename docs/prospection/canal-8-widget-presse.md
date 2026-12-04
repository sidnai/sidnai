# Canal 8 — Widget « coût du chauffage » pour la presse locale

Un journal local, un site d'information ou un bulletin municipal intègre sur
sa page un petit simulateur : le lecteur indique son énergie, sa consommation
(ou sa facture) et sa surface ; le widget estime sa facture annuelle actuelle
et celle d'une pompe à chaleur air/eau, puis propose **« Vérifier mon
éligibilité »**, qui ouvre le simulateur dans un nouvel onglet avec le canal
`PRESSE` et le code du partenaire.

- Page : `/widget/cout-chauffage?p=CODE` (`src/app/widget/cout-chauffage/`)
- Moteur : `src/lib/prospection/cout-chauffage.ts` (pur, centimes, testé dans
  `tests/cout-chauffage.test.ts`)
- Lien sortant : `/eligibilite?p=CODE&c=PRESSE`, `target="_blank"`
- Le widget **n'enregistre rien** : aucune donnée saisie n'est transmise.
  Seul le simulateur d'éligibilité, après accord explicite, crée une demande.

## 1. Paramètres à renseigner (Administration → Paramètres, catégorie PROSPECTION)

Aucun prix ni coefficient n'est codé dans l'application. **Tant qu'un seul
paramètre est vide, le widget affiche « Simulateur en cours de paramétrage »
et uniquement le bouton d'éligibilité.**

| Clé | Contenu | Source à utiliser |
|---|---|---|
| `PROSPECTION_PRIX_FIOUL_EUR_L` | prix TTC du fioul domestique, €/L | SDES, base Pégase |
| `PROSPECTION_PRIX_GAZ_EUR_KWH` | prix TTC du kWh de gaz, hors abonnement | SDES, base Pégase |
| `PROSPECTION_PRIX_GPL_EUR_KG` | prix TTC du propane en citerne, €/kg | SDES, base Pégase |
| `PROSPECTION_PRIX_ELEC_EUR_KWH` | prix TTC du kWh d'électricité, hors abonnement | SDES, base Pégase, ou TRV (CRE) |
| `PROSPECTION_PCI_FIOUL_KWH_L` | kWh par litre de fioul | valeur conventionnelle réglementaire (arrêté DPE 3CL / CEE) |
| `PROSPECTION_PCI_GAZ_KWH_M3` | kWh par m³ de gaz, même base (PCS) que le prix | coefficient GRDF ou valeur conventionnelle |
| `PROSPECTION_PCI_GPL_KWH_KG` | kWh par kg de propane | valeur conventionnelle réglementaire |
| `PROSPECTION_RENDEMENT_CHAUDIERE_FIOUL` | rendement annuel retenu, en fraction | valeurs par défaut 3CL, à justifier |
| `PROSPECTION_RENDEMENT_CHAUDIERE_GAZ` | idem, même base que la conversion m³ → kWh | valeurs par défaut 3CL |
| `PROSPECTION_RENDEMENT_CHAUDIERE_GPL` | idem | valeurs par défaut 3CL |
| `PROSPECTION_SCOP_PAC_AIR_EAU` | SCOP retenu, valeur prudente | SCOP certifié (Eurovent / Keymark) des modèles posés |
| `PROSPECTION_PRIX_SOURCE` | texte affiché au lecteur, ex. « Prix moyens SDES – Pégase, relevé de [mois année] » | — |

Les prix sont saisis en euros avec jusqu'à 6 décimales (« 0,2016 »), les
coefficients en nombres décimaux (« 0,85 », pas « 85 % »). Ils sont à mettre à
jour à chaque nouveau relevé publié, avec la date dans `PROSPECTION_PRIX_SOURCE`.

Calcul : énergie achetée = quantité × contenu énergétique (ou facture ÷ prix) ;
chaleur utile = énergie achetée × rendement (électricité directe : 1) ;
électricité PAC = chaleur utile ÷ SCOP ; coûts = quantités × prix. Hors
abonnements, entretien et aides. Les montants sont affichés arrondis à la
dizaine d'euros et précédés de « ≈ ».

## 2. Code d'intégration à remettre au journal

Créer d'abord le partenaire (type `PRESSE`) dans **Partenaires** pour obtenir
son code, puis transmettre :

```html
<!-- Contenu proposé par Groupe FOURIER — partenariat éditorial -->
<aside style="max-width:640px;margin:1.5rem auto">
  <p style="font:600 12px/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.04em;color:#555;margin:0 0 .4rem">
    Contenu proposé par Groupe FOURIER
  </p>
  <iframe
    src="https://[DOMAINE-DU-CRM]/widget/cout-chauffage?p=[CODE-PARTENAIRE]"
    title="Estimer le coût de son chauffage — contenu proposé par Groupe FOURIER"
    width="100%" height="760" loading="lazy"
    style="border:1px solid #ddd;border-radius:12px"
    referrerpolicy="strict-origin-when-cross-origin"
    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox">
  </iframe>
</aside>
```

- `[DOMAINE-DU-CRM]` : domaine public HTTPS de l'application.
- `sandbox` : `allow-popups` et `allow-popups-to-escape-sandbox` sont
  nécessaires pour que le bouton ouvre le simulateur dans un nouvel onglet.
- Hauteur conseillée : 760 px (résultat affiché) ; 360 px suffisent tant que le
  widget est « en cours de paramétrage ».

### En-têtes de sécurité

L'intégration en iframe est interdite sur tout le site (`X-Frame-Options:
DENY` et `Content-Security-Policy: frame-ancestors 'none'`), **sauf** sous
`/widget/…`, autorisé depuis n'importe quel site HTTPS
(`frame-ancestors https:`), sans `X-Frame-Options`. Voir `next.config.ts`.
Le simulateur `/eligibilite` reste non intégrable : il s'ouvre toujours dans
un onglet à notre adresse, ce qui garantit au lecteur qu'il sait à qui il
confie ses informations.

## 3. Conformité : partenariat éditorial, pas de publicité déguisée

- **Signalement clair** : la mention « Contenu proposé par Groupe FOURIER »
  figure dans le widget (en tête) **et** doit figurer dans la page du journal,
  au-dessus de l'iframe (code ci-dessus). Si le journal est rémunéré ou reçoit
  une contrepartie, le contenu est une communication commerciale et doit être
  présenté comme telle (« partenariat », « publi-information ») : art. 20 de la
  loi n° 2004-575 (LCEN) et pratiques commerciales trompeuses (Code de la
  consommation, art. L121-4, 11° : contenu rédactionnel financé non identifié).
- **Pas d'article de complaisance** : le widget n'est pas présenté comme un
  outil du journal, de la mairie ou d'un service public ; le texte de bas de
  widget précise que l'entreprise est privée et rappelle France Rénov'.
- **Bulletin municipal** : la commune doit pouvoir justifier d'un traitement
  égal des entreprises (intérêt local, information des habitants) ; prévoir
  une convention écrite précisant l'absence d'exclusivité et la mention
  « contenu proposé par ».
- **Aucun montant d'aide** n'est affiché dans le widget ; l'éligibilité se
  vérifie dans le simulateur, puis sur l'avis d'imposition (voir
  `pipeline-leads.md`).
- **Données** : le widget ne dépose aucun cookie, ne mesure pas l'audience et
  n'enregistre aucune saisie. La demande de rappel, avec son consentement, se
  fait uniquement dans le simulateur.
- **Estimation** : les résultats sont indicatifs et présentés comme tels
  (« ≈ », hors abonnements, source des prix affichée). Pas de promesse
  d'économie chiffrée hors du widget (communiqués, articles) sans la même
  méthode et les mêmes mentions.

## 4. Suivi

Les demandes arrivent avec le canal **Presse locale** et le partenaire du
code `?p=` : filtre « Canal » et « Partenaire » de la liste **Demandes**,
blocs « Demandes par canal » et « Partenaires les plus actifs » du tableau de
bord Prospection.
