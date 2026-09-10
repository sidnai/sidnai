/**
 * Utilitaires géographiques dérivés du code postal.
 *
 * Le département est DÉDUIT du code postal ; il n'est jamais ressaisi.
 * La zone Île-de-France sert au barème de ressources MaPrimeRénov'.
 */

/** Départements composant la région Île-de-France. */
const DEPARTEMENTS_IDF = ['75', '77', '78', '91', '92', '93', '94', '95'] as const;

/**
 * Déduit le code département d'un code postal français.
 * Gère la Corse (2A/2B) et les DROM (3 chiffres).
 */
export function departementDepuisCodePostal(codePostal: string): string | null {
  const cp = codePostal.replace(/\s/g, '');
  if (!/^\d{5}$/.test(cp)) return null;

  // DROM : 971 à 978
  if (cp.startsWith('97') || cp.startsWith('98')) return cp.slice(0, 3);

  // Corse : 20000-20199 -> 2A, 20200-20620 -> 2B
  if (cp.startsWith('20')) {
    const reste = Number.parseInt(cp.slice(2), 10);
    return reste < 200 ? '2A' : '2B';
  }

  return cp.slice(0, 2);
}

export function estIleDeFrance(departement: string | null): boolean {
  if (!departement) return false;
  return (DEPARTEMENTS_IDF as readonly string[]).includes(departement);
}

/** Validation souple du PDL/PRM : 14 chiffres, mais jamais bloquante. */
export function pdlValide(pdl: string): boolean {
  return /^\d{14}$/.test(pdl.replace(/\s/g, ''));
}

export function formaterTelephone(numero: string): string {
  const chiffres = numero.replace(/\D/g, '');
  if (chiffres.length !== 10) return numero;
  return chiffres.replace(/(\d{2})(?=\d)/g, '$1 ').trim();
}
