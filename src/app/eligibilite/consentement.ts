/** Texte de consentement affiché ET archivé avec chaque demande. */
export const TEXTE_CONSENTEMENT =
  "J'accepte que Groupe FOURIER utilise ces informations pour me rappeler au sujet de mon projet de pompe à chaleur. " +
  "Je peux retirer mon accord à tout moment. Mes données sont conservées 3 ans au plus après le dernier contact.";

/** Phrase ajoutée au consentement de la seule page /thermographie. */
export const MENTION_CONSENTEMENT_THERMOGRAPHIE =
  "J'accepte qu'une image thermique de la façade de mon logement soit prise, uniquement après un rendez-vous convenu avec mon foyer.";

/**
 * Texte de consentement complet, tel qu'affiché par la page du canal et
 * archivé avec la demande. Seule la thermographie ajoute une phrase.
 */
export function texteConsentement(canal?: string | null): string {
  return canal === 'THERMOGRAPHIE' ? `${TEXTE_CONSENTEMENT} ${MENTION_CONSENTEMENT_THERMOGRAPHIE}` : TEXTE_CONSENTEMENT;
}
