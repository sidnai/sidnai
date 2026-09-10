/**
 * Arithmétique monétaire du CRM.
 *
 * RÈGLE ABSOLUE : aucun montant n'est jamais manipulé en nombre flottant.
 * Tout est exprimé en CENTIMES ENTIERS (`number` entier, sûr jusqu'à
 * 9 007 199 254 740 991 centimes). Les conversions vers/depuis l'euro se font
 * uniquement aux frontières (saisie utilisateur, affichage, PDF).
 */

export type Cents = number;

export class MoneyError extends Error {}

function assertSafeCents(value: number, context: string): asserts value is Cents {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new MoneyError(`${context} : montant non entier (${value}). Les montants sont en centimes entiers.`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${context} : montant hors plage sûre (${value}).`);
  }
}

/** Convertit des euros (nombre ou chaîne saisie) en centimes entiers. */
export function eurosToCents(input: number | string): Cents {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new MoneyError(`Valeur en euros invalide : ${input}`);
    // Passage par une chaîne à 2 décimales : évite 16390.1 * 100 === 1639010.0000000002
    return eurosToCents(input.toFixed(2));
  }
  const normalised = input.trim().replace(/\s/g, '').replace(/ /g, '').replace(',', '.').replace(/€/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalised)) {
    throw new MoneyError(`Valeur en euros invalide : "${input}"`);
  }
  const negative = normalised.startsWith('-');
  const [wholeRaw, fracRaw = ''] = normalised.replace('-', '').split('.');
  const whole = wholeRaw ?? '0';
  const frac = fracRaw.padEnd(2, '0');
  const cents = Number(whole) * 100 + Number(frac);
  return negative ? -cents : cents;
}

/** Raccourci de lecture pour les barèmes : `eur(16390)` === 1 639 000 centimes. */
export const eur = eurosToCents;

export function centsToEuros(cents: Cents): number {
  assertSafeCents(cents, 'centsToEuros');
  return cents / 100;
}

export function addCents(...values: Cents[]): Cents {
  let total = 0;
  for (const value of values) {
    assertSafeCents(value, 'addCents');
    total += value;
  }
  assertSafeCents(total, 'addCents (résultat)');
  return total;
}

export function subtractCents(base: Cents, ...values: Cents[]): Cents {
  assertSafeCents(base, 'subtractCents');
  let total = base;
  for (const value of values) {
    assertSafeCents(value, 'subtractCents');
    total -= value;
  }
  assertSafeCents(total, 'subtractCents (résultat)');
  return total;
}

export function multiplyCents(cents: Cents, quantity: number): Cents {
  assertSafeCents(cents, 'multiplyCents');
  if (!Number.isInteger(quantity)) throw new MoneyError('La quantité doit être un entier.');
  return cents * quantity;
}

/**
 * Applique un pourcentage exprimé en points de base (1 % = 100 bps),
 * avec arrondi au centime le plus proche (demi vers le haut en valeur absolue).
 */
export function applyBasisPoints(cents: Cents, bps: number): Cents {
  assertSafeCents(cents, 'applyBasisPoints');
  if (!Number.isInteger(bps)) throw new MoneyError('Les points de base doivent être un entier.');
  const product = cents * bps;
  const sign = product < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(product) / 10_000);
}

/** Le reste à charge ne peut pas être négatif : il est borné à zéro. */
export function clampToZero(cents: Cents): Cents {
  assertSafeCents(cents, 'clampToZero');
  return cents < 0 ? 0 : cents;
}

const EUR_FORMATTER = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const EUR_FORMATTER_COMPACT = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatCents(cents: Cents): string {
  assertSafeCents(cents, 'formatCents');
  return EUR_FORMATTER.format(cents / 100);
}

/** Affichage commercial : masque les centimes quand le montant est rond. */
export function formatCentsCompact(cents: Cents): string {
  assertSafeCents(cents, 'formatCentsCompact');
  return cents % 100 === 0 ? EUR_FORMATTER_COMPACT.format(cents / 100) : formatCents(cents);
}
