import { prisma } from '@/lib/db';
import { Carte } from '@/components/ui';
import { FormulaireLigne } from '@/components/admin/formulaire-ligne';
import { modifierTexte } from '../actions';

export const dynamic = 'force-dynamic';

export default async function AdminTextes() {
  const textes = await prisma.textTemplate.findMany({
    orderBy: [{ requiresLegalValidation: 'desc' }, { code: 'asc' }],
  });

  return (
    <div className="space-y-4">
      <div className="alerte alerte-info">
        Un texte marqué « validation contractuelle requise » ne peut pas être activé tant qu'il n'a pas été validé.
        Tant qu'il est inactif, il n'apparaît pas sur les devis.
      </div>

      {textes.map((texte) => (
        <Carte
          key={texte.id}
          titre={texte.label}
          action={
            <div className="flex gap-1.5">
              <span className="badge badge-neutre">v{texte.version}</span>
              <span className={`badge ${texte.active ? 'badge-succes' : 'badge-neutre'}`}>
                {texte.active ? 'Actif' : 'Inactif'}
              </span>
              {texte.requiresLegalValidation && (
                <span className={`badge ${texte.validatedAt ? 'badge-succes' : 'badge-danger'}`}>
                  {texte.validatedAt ? 'Validé' : 'À valider'}
                </span>
              )}
            </div>
          }
        >
          <p className="mb-2 font-mono text-xs text-encre-300">{texte.code}</p>
          <FormulaireLigne action={modifierTexte}>
            <input type="hidden" name="id" value={texte.id} />
            <label className="block">
              <span className="etiquette">Contenu</span>
              <textarea name="content" rows={6} className="champ font-mono text-sm" defaultValue={texte.content} />
            </label>
            <div className="flex flex-wrap gap-4">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="active"
                  value="true"
                  className="h-5 w-5 accent-menthe-600"
                  defaultChecked={texte.active}
                />
                Afficher sur les devis
              </label>
              {texte.requiresLegalValidation && (
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="validate"
                    value="true"
                    className="h-5 w-5 accent-menthe-600"
                    defaultChecked={Boolean(texte.validatedAt)}
                  />
                  Validation contractuelle obtenue
                </label>
              )}
            </div>
          </FormulaireLigne>
          {texte.validatedBy && (
            <p className="mt-2 text-xs text-encre-500">
              Validé par {texte.validatedBy} le {texte.validatedAt?.toLocaleDateString('fr-FR')}.
            </p>
          )}
        </Carte>
      ))}
    </div>
  );
}
