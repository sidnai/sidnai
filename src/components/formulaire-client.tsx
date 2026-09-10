'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { Carte, Champ, ChoixGroupe } from '@/components/ui';
import { BarreAction } from '@/components/progression';

interface ValeursClient {
  civility?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  siteAddressLine1?: string | null;
  sitePostalCode?: string | null;
  siteCity?: string | null;
  siteDiffere?: boolean;
}

function Bouton({ libelle }: { libelle: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending}>
      {pending ? 'Enregistrement…' : libelle}
    </button>
  );
}

export function FormulaireClient({
  action,
  valeurs,
  libelleBouton,
}: {
  action: (prev: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  valeurs?: ValeursClient;
  libelleBouton: string;
}) {
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});
  const [chantierDiffere, setChantierDiffere] = useState(valeurs?.siteDiffere ?? false);

  return (
    <form action={formAction} className="space-y-4">
      <Carte titre="Le client">
        <div className="space-y-4">
          <Champ label="Civilité" obligatoire>
            <ChoixGroupe
              name="civility"
              colonnes={3}
              valeurParDefaut={valeurs?.civility ?? 'M'}
              options={[
                { valeur: 'M', libelle: 'Monsieur' },
                { valeur: 'MME', libelle: 'Madame' },
                { valeur: 'M_ET_MME', libelle: 'M. et Mme' },
              ]}
            />
          </Champ>

          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Prénom" obligatoire>
              <input
                name="firstName"
                required
                autoComplete="given-name"
                autoCapitalize="words"
                className="champ"
                defaultValue={valeurs?.firstName ?? ''}
              />
            </Champ>
            <Champ label="Nom" obligatoire>
              <input
                name="lastName"
                required
                autoComplete="family-name"
                autoCapitalize="words"
                className="champ"
                defaultValue={valeurs?.lastName ?? ''}
              />
            </Champ>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Téléphone" obligatoire>
              <input
                name="phone"
                type="tel"
                inputMode="tel"
                required
                autoComplete="tel"
                className="champ"
                placeholder="06 12 34 56 78"
                defaultValue={valeurs?.phone ?? ''}
              />
            </Champ>
            <Champ label="E-mail" hint="Utile pour envoyer le devis signé.">
              <input
                name="email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoComplete="email"
                className="champ"
                defaultValue={valeurs?.email ?? ''}
              />
            </Champ>
          </div>
        </div>
      </Carte>

      <Carte titre="Adresse">
        <div className="space-y-4">
          <Champ label="Adresse" obligatoire>
            <input
              name="addressLine1"
              required
              autoComplete="street-address"
              className="champ"
              placeholder="12 rue des Lilas"
              defaultValue={valeurs?.addressLine1 ?? ''}
            />
          </Champ>
          <Champ label="Complément d'adresse">
            <input name="addressLine2" className="champ" defaultValue={valeurs?.addressLine2 ?? ''} />
          </Champ>
          <div className="grid grid-cols-[7rem_1fr] gap-4">
            <Champ label="Code postal" obligatoire hint="Le département est déduit automatiquement.">
              <input
                name="postalCode"
                required
                inputMode="numeric"
                pattern="\d{5}"
                maxLength={5}
                autoComplete="postal-code"
                className="champ"
                defaultValue={valeurs?.postalCode ?? ''}
              />
            </Champ>
            <Champ label="Ville" obligatoire>
              <input
                name="city"
                required
                autoComplete="address-level2"
                autoCapitalize="words"
                className="champ"
                defaultValue={valeurs?.city ?? ''}
              />
            </Champ>
          </div>

          <label className="option-carte">
            <input
              type="checkbox"
              name="siteDiffere"
              className="h-6 w-6 shrink-0 accent-flamme-600"
              checked={chantierDiffere}
              onChange={(event) => setChantierDiffere(event.target.checked)}
            />
            <span className="text-sm font-semibold text-encre-800">
              Le chantier est à une autre adresse
            </span>
          </label>
          <input type="hidden" name="siteSameAsBilling" value={chantierDiffere ? 'false' : 'true'} />

          {chantierDiffere && (
            <div className="space-y-4 rounded-xl bg-encre-50 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-encre-500">Adresse du chantier</p>
              <Champ label="Adresse du chantier">
                <input name="siteAddressLine1" className="champ" defaultValue={valeurs?.siteAddressLine1 ?? ''} />
              </Champ>
              <div className="grid grid-cols-[7rem_1fr] gap-4">
                <Champ label="Code postal">
                  <input
                    name="sitePostalCode"
                    inputMode="numeric"
                    pattern="\d{5}"
                    maxLength={5}
                    className="champ"
                    defaultValue={valeurs?.sitePostalCode ?? ''}
                  />
                </Champ>
                <Champ label="Ville">
                  <input name="siteCity" className="champ" defaultValue={valeurs?.siteCity ?? ''} />
                </Champ>
              </div>
            </div>
          )}
        </div>
      </Carte>

      {state.erreur && (
        <div className="alerte alerte-bloquant" role="alert">
          {state.erreur}
        </div>
      )}

      <BarreAction aide="Enregistré automatiquement : vous pouvez reprendre plus tard.">
        <Bouton libelle={libelleBouton} />
      </BarreAction>
    </form>
  );
}
