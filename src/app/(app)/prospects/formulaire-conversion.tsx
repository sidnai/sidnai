'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { Champ, ChoixGroupe } from '@/components/ui';
import { convertirProspect, type EtatConversion } from './actions';

export interface ValeursConversion {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  addressLine1: string;
  postalCode: string;
  city: string;
  /** Adresse reprise de la rue ciblée : numéro à compléter */
  adresseDepuisZone: boolean;
}

function Bouton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal text-sm" disabled={pending}>
      {pending ? 'Création du dossier…' : 'Créer le dossier client'}
    </button>
  );
}

export function FormulaireConversion({ valeurs }: { valeurs: ValeursConversion }) {
  const [state, action] = useActionState<EtatConversion, FormData>(convertirProspect, {});
  const v = valeurs;
  return (
    <form action={action} className="mt-3 space-y-3 rounded-lg border border-encre-100 p-3">
      <input type="hidden" name="id" value={v.id} />
      <p className="text-xs text-encre-500">
        Vérifiez les champs avant de créer le dossier. Le foyer fiscal (revenu) se saisit ensuite depuis l’avis
        d’imposition, dans le parcours normal.
      </p>
      <Champ label="Civilité" obligatoire>
        <ChoixGroupe
          name="civility"
          colonnes={3}
          obligatoire
          options={[
            { valeur: 'M', libelle: 'Monsieur' },
            { valeur: 'MME', libelle: 'Madame' },
            { valeur: 'M_ET_MME', libelle: 'M. et Mme' },
          ]}
        />
      </Champ>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ label="Prénom" obligatoire hint="Découpé automatiquement depuis le nom saisi : à vérifier.">
          <input name="firstName" className="champ" defaultValue={v.firstName} required />
        </Champ>
        <Champ label="Nom" obligatoire>
          <input name="lastName" className="champ" defaultValue={v.lastName} required />
        </Champ>
        <Champ label="Téléphone" obligatoire>
          <input name="phone" type="tel" className="champ" defaultValue={v.phone} required />
        </Champ>
        <Champ label="E-mail">
          <input name="email" type="email" className="champ" defaultValue={v.email} />
        </Champ>
      </div>
      <Champ
        label="Adresse"
        obligatoire
        hint={v.adresseDepuisZone ? 'Rue reprise de la zone du courrier : ajoutez le numéro.' : undefined}
      >
        <input name="addressLine1" className="champ" defaultValue={v.addressLine1} required />
      </Champ>
      <Champ label="Complément d’adresse">
        <input name="addressLine2" className="champ" />
      </Champ>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ label="Code postal" obligatoire>
          <input name="postalCode" className="champ" defaultValue={v.postalCode} inputMode="numeric" required />
        </Champ>
        <Champ label="Ville" obligatoire>
          <input name="city" className="champ" defaultValue={v.city} required />
        </Champ>
      </div>
      {state.erreur && <p className="alerte alerte-bloquant text-sm">{state.erreur}</p>}
      <Bouton />
    </form>
  );
}
