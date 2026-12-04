/** Schémas de validation partagés entre les actions serveur. */

import { z } from 'zod';

export const clientSchema = z.object({
  civility: z.enum(['M', 'MME', 'M_ET_MME']),
  firstName: z.string().trim().min(1, 'Le prénom est obligatoire.').max(80),
  lastName: z.string().trim().min(1, 'Le nom est obligatoire.').max(80),
  phone: z
    .string()
    .trim()
    .min(1, 'Le téléphone est obligatoire.')
    .regex(/^[\d\s+().-]{8,20}$/, 'Numéro de téléphone invalide.'),
  email: z.union([z.string().trim().email('Adresse e-mail invalide.'), z.literal('')]),
  addressLine1: z.string().trim().min(1, "L'adresse est obligatoire.").max(160),
  addressLine2: z.string().trim().max(160).optional(),
  postalCode: z.string().trim().regex(/^\d{5}$/, 'Code postal à 5 chiffres.'),
  city: z.string().trim().min(1, 'La ville est obligatoire.').max(80),
  siteSameAsBilling: z.boolean(),
  siteAddressLine1: z.string().trim().max(160).optional(),
  siteAddressLine2: z.string().trim().max(160).optional(),
  sitePostalCode: z.union([z.string().trim().regex(/^\d{5}$/), z.literal('')]).optional(),
  siteCity: z.string().trim().max(80).optional(),
});

export const foyerSchema = z.object({
  peopleCount: z.coerce.number().int().min(1, 'Au moins 1 personne.').max(20),
  taxableIncomeEuros: z.coerce
    .number()
    .min(0, 'Le revenu fiscal de référence ne peut pas être négatif.')
    .max(10_000_000),
  ileDeFrance: z.boolean(),
});

const optionalInt = (min: number, max: number, message: string) =>
  z.union([z.coerce.number().int().min(min, message).max(max, message), z.literal('').transform(() => null)]).nullable();

export const logementSchema = z.object({
  propertyType: z.enum(['MAISON', 'APPARTEMENT']).nullable(),
  primaryResidence: z.boolean().nullable(),
  livingAreaM2: optionalInt(1, 2000, 'Surface habitable invalide.'),
  heatedAreaM2: optionalInt(1, 2000, 'Surface chauffée invalide.'),
  ceilingHeightCm: optionalInt(150, 600, 'Hauteur sous plafond invalide (en cm).'),
  constructionYear: optionalInt(1600, 2100, 'Année de construction invalide.'),
  insulationLevel: z
    .enum(['TRES_BONNE', 'BONNE', 'MOYENNE', 'FAIBLE', 'TRES_FAIBLE', 'INCONNU'])
    .nullable(),
  existingHeating: z
    .enum(['CHAUDIERE_FIOUL', 'CHAUDIERE_GAZ', 'CHAUDIERE_GPL', 'CHAUDIERE_CHARBON', 'CHAUDIERE_BOIS', 'ELECTRIQUE', 'POMPE_A_CHALEUR', 'AUTRE', 'AUCUN'])
    .nullable(),
  emitterType: z
    .enum([
      'RADIATEURS_HAUTE_TEMPERATURE',
      'RADIATEURS_BASSE_TEMPERATURE',
      'PLANCHER_CHAUFFANT',
      'VENTILO_CONVECTEURS',
      'MIXTE',
      'AUCUN',
    ])
    .nullable(),
  targetFlowTempC: optionalInt(20, 80, 'Température de départ invalide.'),
  domesticHotWater: z
    .enum(['BALLON_ELECTRIQUE', 'PRODUCTION_CHAUDIERE', 'BALLON_THERMODYNAMIQUE', 'AUTRE', 'AUCUN'])
    .nullable(),
  climateZoneCode: z.string().trim().max(20).nullable(),
  powerSupply: z.enum(['MONOPHASE', 'TRIPHASE']).nullable(),
  subscribedPowerKva: optionalInt(3, 250, 'Puissance souscrite invalide.'),
  pdlPrm: z.string().trim().max(30).nullable(),
  linkyMeter: z.boolean().nullable(),
  meterSerialNumber: z.string().trim().max(60).nullable(),
  panelObservations: z.string().trim().max(2000).nullable(),
});

/** Convertit un champ de formulaire vide en null, sinon renvoie la chaîne. */
export function champ(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  if (value === null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

export function champBool(formData: FormData, name: string): boolean | null {
  const value = champ(formData, name);
  if (value === null) return null;
  return value === 'true' || value === 'on' || value === 'oui';
}
