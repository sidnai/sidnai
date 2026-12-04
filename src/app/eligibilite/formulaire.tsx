'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { CanalFixablePublic } from '@/lib/prospection/partenaires';
import { ChoixGroupe } from '@/components/ui';
import { simuler, type EtatSimulateur } from './actions';

const LIBELLES: Record<string, string> = {
  BLEU: 'Bleu — revenus très modestes',
  JAUNE: 'Jaune — revenus modestes',
  VIOLET: 'Violet — revenus intermédiaires',
  ROSE: 'Rose — revenus supérieurs',
};

function Bouton({ titre }: { titre: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large w-full" disabled={pending}>
      {pending ? 'Vérification…' : titre}
    </button>
  );
}

export interface ProprietesSimulateur {
  codeZone: string;
  consentement: string;
  /** Phrase ajoutée sous le consentement par une page précise (ex. thermographie). */
  mentionConsentement?: string;
  /**
   * Canal imposé par la page (THERMOGRAPHIE, ou PRESSE lu dans ?c=) ; limité à
   * la liste blanche CANAUX_FIXABLES_PUBLIC, revérifiée côté serveur.
   */
  canal?: CanalFixablePublic;
  /** Code partenaire lu dans ?p= ; vérifié côté serveur (partenaire actif). */
  codePartenaire?: string;
  titreBouton?: string;
}

export function FormulaireSimulateur({
  codeZone,
  consentement,
  mentionConsentement,
  canal,
  codePartenaire,
  titreBouton = 'Vérifier mon éligibilité',
}: ProprietesSimulateur) {
  const [etat, action] = useActionState<EtatSimulateur, FormData>(simuler, {});
  const r = etat.resultat;

  if (r) {
    return (
      <div className="space-y-4" role="status">
        {r.verdict === 'CIBLE' && (
          <div className="alerte alerte-info">
            <p className="font-bold">
              {r.profil === 'BLEU'
                ? 'Votre foyer semble pouvoir bénéficier des aides les plus élevées pour une pompe à chaleur.'
                : 'Votre foyer semble éligible à une pompe à chaleur, avec les aides auxquelles votre foyer pourrait avoir droit, selon ses revenus.'}
            </p>
            <p className="mt-1 text-sm">Profil estimé : {LIBELLES[r.profil]}.</p>
          </div>
        )}
        {r.verdict === 'A_ETUDIER' && (
          <div className="alerte alerte-attention">
            <p className="font-bold">Votre situation demande une courte étude.</p>
            {r.raisons.map((x) => <p key={x} className="mt-1 text-sm">{x}</p>)}
          </div>
        )}
        {r.verdict === 'HORS_CIBLE' && (
          <div className="alerte alerte-attention">
            <p className="font-bold">Notre offre ne semble pas correspondre à votre situation.</p>
            {r.raisons.map((x) => <p key={x} className="mt-1 text-sm">{x}</p>)}
            <p className="mt-2 text-sm">
              Le service public France Rénov&apos; peut aussi vous conseiller : france-renov.gouv.fr
            </p>
          </div>
        )}
        <p className="text-sm text-encre-600">
          {r.rappel
            ? 'Un conseiller vous rappelle sous 48 h ouvrées. Le profil sera confirmé avec votre avis d’imposition.'
            : r.verdict !== 'HORS_CIBLE'
              ? 'Pour être rappelé, refaites la simulation en indiquant votre nom et votre téléphone.'
              : 'Aucune donnée vous concernant n’a été enregistrée.'}
        </p>
        <p className="text-xs text-encre-500">
          Estimation fondée sur vos déclarations et les plafonds de ressources de l’ANAH. Elle ne constitue ni une
          offre ni un engagement sur le montant des aides.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="codeZone" value={codeZone} />
      <input type="hidden" name="canal" value={canal ?? ''} />
      <input type="hidden" name="p" value={codePartenaire ?? ''} />
      <input type="text" name="site" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

      <fieldset className="space-y-2">
        <legend className="etiquette">Êtes-vous propriétaire et occupez-vous le logement ?</legend>
        <ChoixGroupe name="proprietaireOccupant" obligatoire options={[{ valeur: 'OUI', libelle: 'Oui' }, { valeur: 'NON', libelle: 'Non' }]} />
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="etiquette">Est-ce une maison individuelle ?</legend>
        <ChoixGroupe name="maison" obligatoire options={[{ valeur: 'OUI', libelle: 'Oui' }, { valeur: 'NON', libelle: 'Non, un appartement' }]} />
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="etiquette">Comment vous chauffez-vous aujourd’hui ?</legend>
        <ChoixGroupe
          name="chauffage"
          obligatoire
          options={[
            { valeur: 'CHAUDIERE_FIOUL', libelle: 'Chaudière fioul' },
            { valeur: 'CHAUDIERE_GAZ', libelle: 'Chaudière gaz' },
            { valeur: 'CHAUDIERE_GPL', libelle: 'Chaudière GPL / propane' },
            { valeur: 'CHAUDIERE_CHARBON', libelle: 'Chaudière charbon' },
            { valeur: 'ELECTRIQUE', libelle: 'Radiateurs électriques' },
            { valeur: 'CHAUDIERE_BOIS', libelle: 'Bois' },
            { valeur: 'POMPE_A_CHALEUR', libelle: 'Pompe à chaleur' },
            { valeur: 'AUTRE', libelle: 'Autre' },
          ]}
        />
      </fieldset>

      <div className="grid grid-cols-2 items-end gap-3">
        <label className="block">
          <span className="etiquette">Code postal</span>
          <input name="codePostal" inputMode="numeric" maxLength={5} required className="champ" placeholder="69000" />
        </label>
        <label className="block">
          <span className="etiquette">Personnes dans le foyer</span>
          <input name="peopleCount" type="number" min={1} max={20} required className="champ" defaultValue={2} />
        </label>
      </div>

      <label className="block">
        <span className="etiquette">Revenu fiscal de référence (€)</span>
        <input name="rfr" inputMode="decimal" required className="champ" placeholder="24 500" />
        <span className="mt-1 block text-xs text-encre-500">
          Sur votre dernier avis d’imposition, en première page. Ce montant sert uniquement au calcul et n’est pas
          conservé.
        </span>
      </label>

      <div className="space-y-3 rounded-xl bg-encre-50 p-4">
        <p className="text-sm font-semibold text-encre-800">Être rappelé par un conseiller (facultatif)</p>
        <label className="block">
          <span className="etiquette">Nom</span>
          <input name="nom" autoComplete="name" className="champ" />
        </label>
        <label className="block">
          <span className="etiquette">Téléphone</span>
          <input name="telephone" type="tel" autoComplete="tel" className="champ" placeholder="06 12 34 56 78" />
        </label>
        <label className="block">
          <span className="etiquette">E-mail</span>
          <input name="email" type="email" autoComplete="email" className="champ" />
        </label>
        <label className="flex items-start gap-2 text-xs text-encre-600">
          <input type="checkbox" name="consentement" className="mt-0.5" />
          <span>
            {consentement}
            {mentionConsentement ? <> {mentionConsentement}</> : null}
          </span>
        </label>
      </div>

      {etat.erreur && (
        <div className="alerte alerte-bloquant" role="alert">
          {etat.erreur}
        </div>
      )}

      <Bouton titre={titreBouton} />
    </form>
  );
}
