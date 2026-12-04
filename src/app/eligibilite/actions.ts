'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { audit } from '@/lib/server/audit';
import { departementDepuisCodePostal, estIleDeFrance } from '@/lib/geo';
import { eurosToCents } from '@/lib/money';
import { evaluerSimulateur, type Verdict } from '@/lib/prospection/eligibilite';
import { calculerPriorite, echeanceRappel } from '@/lib/prospection/priorite';
import { resoudreCanal } from '@/lib/prospection/partenaires';
import {
  MESSAGE_TROP_DE_DEMANDES,
  autoriserDemandeRappel,
  creerLimiteursRappel,
  debutFenetreDoublon,
  ipClient,
  normaliserTelephone,
  proxyDeConfiance,
} from '@/lib/prospection/anti-abus';
import { loadAidScheme } from '@/lib/server/snapshots';
import { texteConsentement } from './consentement';
import { partenaireActifParCode } from './partenaire';

export interface EtatSimulateur {
  erreur?: string;
  resultat?: { verdict: Verdict; profil: string; raisons: string[]; rappel: boolean };
}

/**
 * Limite de débit des demandes de rappel : par IP si TRUST_PROXY=1 (10/h),
 * sinon par téléphone (3/h) plus un plafond global (300/h). Compteurs EN
 * MÉMOIRE, propres à chaque instance du serveur (remis à zéro au redémarrage,
 * non partagés entre instances) — voir src/lib/prospection/anti-abus.ts.
 */
const limiteurs = creerLimiteursRappel();

/** Demande existante, dans les 30 derniers jours, pour ce téléphone normalisé. */
async function demandeRecenteMemeTelephone(telephone: string, maintenant: Date): Promise<string | null> {
  const normalise = normaliserTelephone(telephone);
  if (!normalise) return null;
  // Même normalisation que normaliserTelephone, en SQL (les numéros sont stockés tels que saisis).
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM (
      SELECT id, regexp_replace(telephone, '[^0-9+]', '', 'g') AS n
        FROM "Prospect"
       WHERE "createdAt" >= ${debutFenetreDoublon(maintenant)}
    ) t
    WHERE regexp_replace(
            CASE WHEN n LIKE '+33%' THEN '0' || substr(n, 4)
                 WHEN n LIKE '0033%' THEN '0' || substr(n, 5)
                 ELSE n END,
            '[^0-9]', '', 'g') = ${normalise}
    LIMIT 1`;
  return rows[0]?.id ?? null;
}

const schema = z.object({
  codeZone: z.string().trim().max(40).regex(/^[A-Z0-9-]*$/i).optional(),
  /** Canal imposé par la page (champ caché) ; ignoré s'il n'est pas dans la liste blanche CANAUX_FIXABLES_PUBLIC. */
  canal: z.string().trim().max(40).optional(),
  /** Code partenaire (?p=) ; ignoré s'il est inconnu ou inactif. */
  p: z.string().trim().max(40).optional(),
  codePostal: z.string().trim().regex(/^\d{5}$/, 'Code postal à 5 chiffres.'),
  peopleCount: z.coerce.number().int().min(1, 'Nombre de personnes invalide.').max(20),
  rfr: z.string().trim().min(1, 'Indiquez le revenu fiscal de référence.'),
  proprietaireOccupant: z.enum(['OUI', 'NON']),
  maison: z.enum(['OUI', 'NON']),
  chauffage: z.enum([
    'CHAUDIERE_FIOUL',
    'CHAUDIERE_GAZ',
    'CHAUDIERE_GPL',
    'CHAUDIERE_CHARBON',
    'ELECTRIQUE',
    'CHAUDIERE_BOIS',
    'POMPE_A_CHALEUR',
    'AUTRE',
  ]),
  nom: z.string().trim().max(120).optional(),
  telephone: z.string().trim().max(30).optional(),
  email: z.string().trim().max(200).optional(),
  consentement: z.literal('on').optional(),
  site: z.string().optional(), // pot de miel anti-robots : doit rester vide
});

export async function simuler(_prev: EtatSimulateur, formData: FormData): Promise<EtatSimulateur> {
  const enTetes = await headers();
  const ip = ipClient(enTetes.get('x-forwarded-for'), enTetes.get('x-real-ip'), proxyDeConfiance(process.env.TRUST_PROXY));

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
  // Seules les demandes de rappel (avec coordonnées) consomment le quota : une
  // simple simulation ne crée rien et ne doit pas bloquer un réseau partagé
  // (CSE, association) derrière une seule adresse IP.
  if (veutRappel && !d.consentement) {
    return { erreur: 'Cochez la case d’accord pour que nous puissions vous rappeler.' };
  }
  if (veutRappel && !/^0[1-9]\d{8}$/.test(normaliserTelephone(d.telephone) ?? '')) {
    return { erreur: 'Numéro de téléphone invalide.' };
  }
  if (veutRappel && !autoriserDemandeRappel(limiteurs, { ip, telephone: d.telephone })) return { erreur: MESSAGE_TROP_DE_DEMANDES };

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
    const existante = await demandeRecenteMemeTelephone(d.telephone!, maintenant);
    if (existante) {
      // Pas de doublon. Même réponse qu'une création, pour ne pas révéler qu'une
      // demande existe déjà pour ce numéro ; trace d'audit sans coordonnées.
      await audit({
        userId: null,
        action: 'PROSPECT_DOUBLON_IGNORE',
        entity: 'Prospect',
        entityId: existante,
        after: { canal, partenaireId: partenaire?.id ?? null, codeZone: d.codeZone || null, verdict: res.verdict },
        reason: `Nouvelle soumission du simulateur avec le même téléphone dans les 30 jours : aucune demande créée.`,
        ipAddress: ip,
      });
      return { resultat: { verdict: res.verdict, profil: res.profil, raisons: res.raisons, rappel } };
    }
    await prisma.prospect.create({
      data: {
        codeZone: d.codeZone || null,
        canal,
        partenaireId: partenaire?.id ?? null,
        priorite: calculerPriorite({ profil: res.profil, chauffage: d.chauffage, verdict: res.verdict, canal }),
        verdict: res.verdict,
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
        consentText: texteConsentement(canal),
      },
    });
  }

  return { resultat: { verdict: res.verdict, profil: res.profil, raisons: res.raisons, rappel } };
}
