'use server';

import { z } from 'zod';
import { prisma } from '@/lib/db';
import { departementDepuisCodePostal, estIleDeFrance } from '@/lib/geo';
import { eurosToCents } from '@/lib/money';
import { evaluerSimulateur, type Verdict } from '@/lib/prospection/eligibilite';
import { calculerPriorite, echeanceRappel } from '@/lib/prospection/priorite';
import { resoudreCanal } from '@/lib/prospection/partenaires';
import { loadAidScheme } from '@/lib/server/snapshots';
import { TEXTE_CONSENTEMENT } from './consentement';
import { partenaireActifParCode } from './partenaire';

export interface EtatSimulateur {
  erreur?: string;
  resultat?: { verdict: Verdict; profil: string; raisons: string[]; rappel: boolean };
}

const schema = z.object({
  codeZone: z.string().trim().max(40).regex(/^[A-Z0-9-]*$/i).optional(),
  /** Canal imposé par la page (champ caché) ; ignoré s'il n'est pas valide. */
  canal: z.string().trim().max(40).optional(),
  /** Code partenaire (?p=) ; ignoré s'il est inconnu ou inactif. */
  p: z.string().trim().max(40).optional(),
  codePostal: z.string().trim().regex(/^\d{5}$/, 'Code postal à 5 chiffres.'),
  peopleCount: z.coerce.number().int().min(1, 'Nombre de personnes invalide.').max(20),
  rfr: z.string().trim().min(1, 'Indiquez le revenu fiscal de référence.'),
  proprietaireOccupant: z.enum(['OUI', 'NON']),
  maison: z.enum(['OUI', 'NON']),
  chauffage: z.enum(['CHAUDIERE_FIOUL', 'CHAUDIERE_GAZ', 'ELECTRIQUE', 'CHAUDIERE_BOIS', 'POMPE_A_CHALEUR', 'AUTRE']),
  nom: z.string().trim().max(120).optional(),
  telephone: z.string().trim().max(30).optional(),
  email: z.string().trim().max(200).optional(),
  consentement: z.literal('on').optional(),
  site: z.string().optional(), // pot de miel anti-robots : doit rester vide
});

export async function simuler(_prev: EtatSimulateur, formData: FormData): Promise<EtatSimulateur> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { erreur: parsed.error.issues[0]?.message ?? 'Formulaire incomplet.' };
  const d = parsed.data;
  if (d.site) return { erreur: 'Envoi refusé.' };

  let rfrCents: number;
  try {
    rfrCents = eurosToCents(d.rfr);
  } catch {
    return { erreur: 'Revenu fiscal de référence invalide (ex. : 24 500).' };
  }
  if (rfrCents < 0) return { erreur: 'Revenu fiscal de référence invalide.' };

  const department = departementDepuisCodePostal(d.codePostal);
  if (!department) return { erreur: 'Code postal inconnu.' };
  const ileDeFrance = estIleDeFrance(department);

  const bareme = await loadAidScheme('PLAFONDS_RESSOURCES', null);
  const res = evaluerSimulateur(
    {
      peopleCount: d.peopleCount,
      rfrCents,
      ileDeFrance,
      proprietaireOccupant: d.proprietaireOccupant === 'OUI',
      maison: d.maison === 'OUI',
      chauffage: d.chauffage,
    },
    bareme?.thresholds ?? [],
  );

  const veutRappel = !!(d.telephone && d.nom);
  if (veutRappel && !d.consentement) {
    return { erreur: 'Cochez la case d’accord pour que nous puissions vous rappeler.' };
  }
  if (veutRappel && !/^(\+33|0)[1-9](\s?\d{2}){4}$/.test(d.telephone!.replace(/[.\-]/g, ' ').replace(/\s+/g, ' '))) {
    return { erreur: 'Numéro de téléphone invalide.' };
  }

  // On n'enregistre que si la personne demande à être rappelée ET entre dans
  // la cible ou mérite une étude. Le RFR déclaré n'est jamais conservé.
  const rappel = veutRappel && res.verdict !== 'HORS_CIBLE';
  if (rappel) {
    const partenaire = await partenaireActifParCode(d.p);
    const canal = resoudreCanal({
      canalChamp: d.canal,
      typePartenaire: partenaire?.type ?? null,
      codeZone: d.codeZone || null,
    });
    const maintenant = new Date();
    await prisma.prospect.create({
      data: {
        codeZone: d.codeZone || null,
        canal,
        partenaireId: partenaire?.id ?? null,
        priorite: calculerPriorite({ profil: res.profil, chauffage: d.chauffage, verdict: res.verdict, canal }),
        rappelAvant: echeanceRappel(maintenant),
        nom: d.nom!,
        telephone: d.telephone!,
        email: d.email || null,
        codePostal: d.codePostal,
        department,
        ileDeFrance,
        peopleCount: d.peopleCount,
        proprietaireOccupant: d.proprietaireOccupant === 'OUI',
        maison: d.maison === 'OUI',
        existingHeating: d.chauffage,
        profilEstime: res.profil,
        consentGivenAt: maintenant,
        consentText: TEXTE_CONSENTEMENT,
      },
    });
  }

  return { resultat: { verdict: res.verdict, profil: res.profil, raisons: res.raisons, rappel } };
}
