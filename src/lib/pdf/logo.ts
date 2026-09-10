/**
 * Chargement du logo destiné aux documents PDF.
 *
 * Le fichier est lu une seule fois puis conservé en mémoire : un devis se
 * génère en quelques secondes, il ne faut pas relire le disque à chaque page.
 * Si le logo est introuvable, les documents se rendent sans lui plutôt que
 * d'échouer — un devis doit toujours pouvoir être édité.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';

let cache: Buffer | null | undefined;

/** Chemin par défaut ; surchargeable par le paramètre COMPANY_LOGO_PATH. */
const CHEMIN_PAR_DEFAUT = 'public/logo-devis.png';

export async function chargerLogo(cheminRelatif?: string | null): Promise<Buffer | null> {
  const chemin = cheminRelatif?.trim() || CHEMIN_PAR_DEFAUT;

  if (chemin === CHEMIN_PAR_DEFAUT && cache !== undefined) return cache;

  try {
    // Le chemin reste cantonné au répertoire de l'application.
    const resolu = path.resolve(process.cwd(), chemin.replace(/^\/+/, ''));
    if (!resolu.startsWith(process.cwd())) return null;

    const contenu = await readFile(resolu);
    if (chemin === CHEMIN_PAR_DEFAUT) cache = contenu;
    return contenu;
  } catch {
    if (chemin === CHEMIN_PAR_DEFAUT) cache = null;
    return null;
  }
}
