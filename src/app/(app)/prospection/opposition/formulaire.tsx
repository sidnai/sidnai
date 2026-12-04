'use client';

import { useActionState } from 'react';
import { enregistrerOpposition, opposerSuggestions, type EtatOpposition } from '../actions';

const MOTIFS = [
  ['COURRIER', 'Courrier reçu'],
  ['TELEPHONE', 'Appel téléphonique'],
  ['COURRIEL', 'Courriel'],
  ['SUR_PLACE', 'Demande sur place'],
  ['AUTRE', 'Autre'],
] as const;

const nf = (n: number) => n.toLocaleString('fr-FR');

function ChoixMotif({ defaut = 'COURRIER' }: { defaut?: string }) {
  return (
    <label className="block">
      <span className="etiquette">Origine de la demande</span>
      <select name="motif" className="champ w-auto" defaultValue={defaut}>
        {MOTIFS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Saisie d'une opposition, avec aide à la saisie réservée aux utilisateurs prospect:manage (page protégée). */
export function FormulaireOpposition() {
  const [etat, action, enCours] = useActionState<EtatOpposition, FormData>(enregistrerOpposition, {});
  const [etatSugg, actionSugg, enCoursSugg] = useActionState<EtatOpposition, FormData>(opposerSuggestions, {});
  const suggestions = etat.suggestions ?? [];

  return (
    <div className="space-y-4">
      {etat.erreur && (
        <div className="alerte alerte-bloquant" role="alert">
          {etat.erreur}
        </div>
      )}
      {etat.retirees !== undefined && etat.retirees > 0 && (
        <div className="alerte alerte-info" role="status">
          Opposition enregistrée. {nf(etat.retirees)} adresse(s) importée(s) supprimée(s) de la base.
        </div>
      )}
      {etat.retirees === 0 && (
        <div className="alerte alerte-attention" role="alert">
          Opposition enregistrée (l’empreinte bloquera les imports futurs), mais aucune adresse de la base n’a été retirée.{' '}
          <strong>
            Aucune adresse ne correspond exactement. Saisissez l’adresse complète : numéro, voie, code postal et commune, comme sur
            l’enveloppe.
          </strong>
        </div>
      )}

      <form action={action} className="space-y-3">
        <label className="block">
          <span className="etiquette">Adresse *</span>
          <input
            name="adresse"
            required
            minLength={5}
            maxLength={300}
            autoComplete="off"
            className="champ"
            placeholder="ex. 12 rue Jean Jaurès 59234 Lourches"
          />
          <span className="mt-1 block text-xs text-encre-500">
            Saisissez l’adresse telle qu’importée (numéro, voie, code postal, commune). Elle n’est pas enregistrée.
          </span>
        </label>
        <ChoixMotif />
        <div className="flex flex-wrap gap-2">
          <button type="submit" name="mode" value="INSCRIRE" className="btn btn-principal text-sm" disabled={enCours}>
            Inscrire sur la liste d’opposition
          </button>
          <button type="submit" name="mode" value="CHERCHER" className="btn btn-secondaire text-sm" disabled={enCours}>
            Chercher dans la base
          </button>
        </div>
      </form>

      {etat.rechercheVide && (
        <p className="text-sm text-encre-500">Aucune adresse de la base ne contient ce texte (dans ce code postal s’il est saisi).</p>
      )}

      {suggestions.length > 0 && (
        <form action={actionSugg} className="carte space-y-3 p-4" aria-label="Adresses proches">
          <p className="text-sm font-semibold text-encre-900">
            Adresses de la base qui contiennent ce texte ({nf(suggestions.length)}) : cochez celles à inscrire
          </p>
          <ul className="space-y-1 text-sm">
            {suggestions.map((s) => (
              <li key={s.id}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="ids" value={s.id} className="mt-1" />
                  <span>{s.adresse}</span>
                </label>
              </li>
            ))}
          </ul>
          <ChoixMotif />
          <button type="submit" className="btn btn-principal text-sm" disabled={enCoursSugg}>
            Inscrire les adresses cochées
          </button>
          {etatSugg.erreur && (
            <div className="alerte alerte-bloquant" role="alert">
              {etatSugg.erreur}
            </div>
          )}
          {etatSugg.retirees !== undefined && (
            <div className="alerte alerte-info" role="status">
              Opposition enregistrée. {nf(etatSugg.retirees)} adresse(s) importée(s) supprimée(s) de la base.
            </div>
          )}
        </form>
      )}
    </div>
  );
}
