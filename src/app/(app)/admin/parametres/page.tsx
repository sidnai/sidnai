import { prisma } from '@/lib/db';
import { Carte } from '@/components/ui';
import { FormulaireLigne } from '@/components/admin/formulaire-ligne';
import { modifierParametre } from '../actions';

export const dynamic = 'force-dynamic';

const CATEGORIES: Record<string, string> = {
  ENTREPRISE: 'Entreprise',
  DEVIS: 'Devis',
  PAIEMENT: 'Paiement',
  DIMENSIONNEMENT: 'Dimensionnement',
  APRES_VENTE: 'Après-vente',
  PLANNING: 'Planning',
  CONTRACTUEL: 'Contractuel',
  SECURITE: 'Sécurité',
};

export default async function AdminParametres() {
  const parametres = await prisma.setting.findMany({ orderBy: [{ category: 'asc' }, { key: 'asc' }] });
  const categories = [...new Set(parametres.map((p) => p.category))];

  return (
    <div className="space-y-4">
      {categories.map((categorie) => (
        <Carte key={categorie} titre={CATEGORIES[categorie] ?? categorie}>
          <div className="space-y-4">
            {parametres
              .filter((p) => p.category === categorie)
              .map((parametre) => (
                <div key={parametre.id} className="rounded-xl border border-encre-100 p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-encre-900">{parametre.label}</span>
                    {parametre.requiresValidation && parametre.value === '' && (
                      <span className="badge badge-alerte">À renseigner</span>
                    )}
                  </div>
                  {parametre.description && (
                    <p className="mb-2 text-xs text-encre-500">{parametre.description}</p>
                  )}
                  <FormulaireLigne action={modifierParametre}>
                    <input type="hidden" name="key" value={parametre.key} />
                    {parametre.type === 'BOOLEAN' ? (
                      <label className="block w-40">
                        <span className="etiquette">Valeur</span>
                        <select name="value" className="champ" defaultValue={parametre.value}>
                          <option value="true">Oui</option>
                          <option value="false">Non</option>
                        </select>
                      </label>
                    ) : (
                      <label className="block">
                        <span className="etiquette">Valeur</span>
                        <input
                          name="value"
                          className="champ"
                          inputMode={parametre.type === 'INT' ? 'numeric' : 'text'}
                          defaultValue={parametre.value}
                        />
                      </label>
                    )}
                  </FormulaireLigne>
                  <p className="mt-1 font-mono text-xs text-encre-300">{parametre.key}</p>
                </div>
              ))}
          </div>
        </Carte>
      ))}
    </div>
  );
}
