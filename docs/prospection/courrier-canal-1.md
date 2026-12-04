# Modèles de courrier — canal 1

Les éléments entre crochets sont à remplir. **Aucun montant n'est pré-rempli** :
il dépend du barème CEE validé et du foyer. À faire relire par le juriste avec
la liste de contrôle de `canal-1-ciblage-dpe.md`, § 4.

Format conseillé : A4 recto, enveloppe à fenêtre (version adressée) ou flyer A5
(version boîtage). En-tête aux couleurs de l'entreprise, jamais aux couleurs
d'un organisme public.

---

## Version A — boîtage non adressé, par rue (`zones.csv`)

> **[LOGO] [RAISON SOCIALE]** — Installateur de pompes à chaleur
> Qualification RGE n° [N°] · SIRET [N°] · [Adresse] · [Téléphone]
>
> **Aux habitants de la [RUE], [COMMUNE]**
>
> **Vous vous chauffez encore au fioul ou au gaz ?**
>
> Dans votre rue, plusieurs maisons sont encore chauffées au fioul ou au gaz.
> Pour les foyers aux revenus modestes et très modestes, le remplacement de la
> chaudière par une pompe à chaleur air/eau peut être en grande partie financé
> par la prime Certificats d'économies d'énergie (CEE) et, selon les cas, par
> MaPrimeRénov'.
>
> **En 2 minutes, vérifiez si votre foyer peut en bénéficier :**
>
> [QR CODE → url_qr de la ligne zones.csv]
> ou [URL courte] — code **[CODE ZONE]**
> ou par téléphone au [N°], du lundi au vendredi, [horaires]
>
> Il vous suffit de connaître le nombre de personnes de votre foyer et le
> revenu fiscal de référence indiqué sur votre avis d'imposition.
>
> Nous vous rappelons uniquement si vous nous le demandez. Aucun engagement :
> la visite technique et le devis sont sans obligation d'achat, et vous
> disposez d'un délai de rétractation de 14 jours après la signature.
>
> *[RAISON SOCIALE] est une entreprise privée. Ce courrier n'émane ni de l'État,
> ni de l'ANAH, ni de France Rénov'. Le service public France Rénov' peut
> aussi vous conseiller : france-renov.gouv.fr, 0 808 800 700.*
>
> *Sélection des rues : base publique des diagnostics de performance
> énergétique (ADEME) et données carroyées de l'INSEE, Licence Ouverte. Aucune
> donnée nominative n'a été utilisée.*

---

## Version B — courrier adressé (`adresses.csv`, option `--adresses`)

> **[LOGO] [RAISON SOCIALE]** — RGE n° [N°] · SIRET [N°]
>
> Aux occupants
> [ADRESSE]
> [CP] [COMMUNE]
>
> [Ville], le [date]
>
> **Objet : remplacement de votre chaudière [fioul / gaz]**
>
> Madame, Monsieur,
>
> La base publique des diagnostics de performance énergétique, publiée par
> l'ADEME, indique que votre logement est chauffé [au fioul / au gaz] et
> classé [F / G] au DPE.
>
> Si votre foyer a des revenus modestes ou très modestes, le remplacement de
> votre chaudière par une pompe à chaleur air/eau peut être en grande partie
> financé par la prime CEE et, selon les cas, par MaPrimeRénov'. Le reste à
> charge se calcule pour votre situation, après vérification de votre avis
> d'imposition.
>
> **Vérifiez votre éligibilité en 2 minutes :** [QR CODE] [URL courte]
> code **[CODE ZONE]**, ou appelez le [N°].
>
> Nous ne vous appellerons pas de notre propre initiative.
>
> [Signature, nom, fonction]
>
> ---
> **Vos données** — [RAISON SOCIALE], [adresse], responsable du traitement, a
> utilisé votre adresse, issue de la base publique DPE de l'ADEME (Licence
> Ouverte), afin de vous adresser ce courrier unique. Base légale : intérêt
> légitime. Nous ne détenons ni votre nom, ni votre téléphone. Votre adresse
> sera supprimée au plus tard le [date de fin de campagne]. Vous pouvez vous
> opposer à tout nouvel envoi et exercer vos droits d'accès et d'effacement :
> [e-mail ou adresse dédiée]. Réclamation possible auprès de la CNIL
> (cnil.fr).
>
> *[RAISON SOCIALE] est une entreprise privée. Ce courrier n'émane ni de l'État,
> ni de l'ANAH, ni de France Rénov'. Le service public France Rénov' peut
> aussi vous conseiller : france-renov.gouv.fr, 0 808 800 700.*

---

## Après le courrier

1. Contact entrant : on relève le **code zone** (QR code, ou on le demande au
   téléphone), puis on l'ajoute à `retours.csv`.
2. Pré-qualification au téléphone : propriétaire occupant ? maison ? énergie
   actuelle ? nombre de personnes ? tranche de RFR ? Ce ne sont que des
   indications : le profil Bleu ou Jaune n'est établi qu'avec l'avis
   d'imposition, dans le CRM.
3. Rendez-vous de visite technique, puis le parcours CRM habituel.
