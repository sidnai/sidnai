'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { seConnecter, type ConnexionState } from './actions';

function BoutonValider() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending}>
      {pending ? 'Connexion…' : 'Se connecter'}
    </button>
  );
}

export function FormulaireConnexion() {
  const [state, action] = useActionState<ConnexionState, FormData>(seConnecter, {});

  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="etiquette">Adresse e-mail</span>
        <input
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          required
          className="champ"
          placeholder="prenom@rapide-chauffage.fr"
        />
      </label>

      <label className="block">
        <span className="etiquette">Mot de passe</span>
        <input name="password" type="password" autoComplete="current-password" required className="champ" />
      </label>

      {state.erreur && (
        <div className="alerte alerte-bloquant" role="alert">
          {state.erreur}
        </div>
      )}

      <BoutonValider />
    </form>
  );
}
