import type { Partenaire } from '@prisma/client';

/** Champs communs à la création et à l'édition d'un partenaire. */
export function ChampsPartenaire({ p }: { p?: Partial<Partenaire> }) {
  const date = p?.conventionSigneeLe ? p.conventionSigneeLe.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }) : '';
  return (
    <>
      <label className="block sm:col-span-2">
        <span className="etiquette">Nom *</span>
        <input name="nom" required maxLength={120} className="champ" defaultValue={p?.nom ?? ''} />
      </label>
      <label className="block">
        <span className="etiquette">Contact</span>
        <input name="contactNom" maxLength={120} className="champ" defaultValue={p?.contactNom ?? ''} />
      </label>
      <label className="block">
        <span className="etiquette">Téléphone</span>
        <input name="telephone" type="tel" maxLength={30} className="champ" defaultValue={p?.telephone ?? ''} />
      </label>
      <label className="block">
        <span className="etiquette">E-mail</span>
        <input name="email" type="email" maxLength={200} className="champ" defaultValue={p?.email ?? ''} />
      </label>
      <label className="block">
        <span className="etiquette">Adresse</span>
        <input name="adresse" maxLength={300} className="champ" defaultValue={p?.adresse ?? ''} />
      </label>
      <label className="block">
        <span className="etiquette">Convention signée le</span>
        <input name="conventionSigneeLe" type="date" className="champ" defaultValue={date} />
      </label>
      <label className="block sm:col-span-2">
        <span className="etiquette">Conditions de la convention (telles que signées)</span>
        <textarea name="conditions" rows={3} maxLength={4000} className="champ" defaultValue={p?.conditions ?? ''} />
        <span className="mt-1 block text-xs text-encre-500">
          Recopiez les conditions écrites de la convention, sans rien y ajouter.
        </span>
      </label>
      <label className="block sm:col-span-2">
        <span className="etiquette">Notes internes</span>
        <textarea name="notes" rows={2} maxLength={4000} className="champ" defaultValue={p?.notes ?? ''} />
      </label>
    </>
  );
}
