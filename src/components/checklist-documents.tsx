'use client';

import { useActionState, useRef, useState, useTransition } from 'react';
import { useFormStatus } from 'react-dom';
import type { DocumentStatus } from '@prisma/client';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import {
  changerStatutDocument,
  importerDocuments,
  supprimerDocument,
} from '@/app/(app)/opportunites/[id]/documents/actions';
import { Carte } from '@/components/ui';
import { CATEGORIES_DOCUMENT as CATEGORIES, STATUTS_DOCUMENT } from '@/lib/categories';

interface Document {
  id: string;
  category: string;
  status: string;
  label: string | null;
  fileName: string | null;
  mimeType: string | null;
  reviewNote: string | null;
  createdAt: string;
}

const STATUTS = STATUTS_DOCUMENT as ReadonlyArray<{ valeur: DocumentStatus; libelle: string; badge: string }>;
const BADGE = new Map(STATUTS.map((s) => [s.valeur as string, s] as const));

function BoutonImport({ actif }: { actif: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending || !actif}>
      {pending ? 'Import…' : 'Importer'}
    </button>
  );
}

export function ChecklistDocuments({
  opportuniteId,
  documents,
  peutControler,
}: {
  opportuniteId: string;
  documents: Document[];
  peutControler: boolean;
}) {
  const action = importerDocuments.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});
  const [nombre, setNombre] = useState(0);
  const [, startTransition] = useTransition();
  const entree = useRef<HTMLInputElement>(null);

  const changer = (documentId: string, statut: DocumentStatus) =>
    startTransition(() => void changerStatutDocument(opportuniteId, documentId, statut));

  return (
    <div className="space-y-4">
      <Carte titre="Ajouter des pièces">
        <form action={formAction} className="space-y-4">
          <label className="block">
            <span className="etiquette">Catégorie</span>
            <select name="category" className="champ" defaultValue="AVIS_IMPOSITION">
              {CATEGORIES.map((categorie) => (
                <option key={categorie.valeur} value={categorie.valeur}>
                  {categorie.libelle}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="etiquette">Libellé</span>
            <input name="label" maxLength={120} className="champ" placeholder="Facultatif" />
          </label>

          {/* Accepte les PDF issus de CamScanner et les photos prises au téléphone. */}
          <input
            ref={entree}
            type="file"
            name="documents"
            accept="application/pdf,image/*"
            multiple
            hidden
            onChange={(event) => setNombre(event.target.files?.length ?? 0)}
          />
          <button type="button" className="btn btn-secondaire w-full" onClick={() => entree.current?.click()}>
            Choisir des fichiers (PDF ou photos)
          </button>

          {nombre > 0 && <p className="text-sm font-semibold text-menthe-700">{nombre} fichier(s) prêt(s).</p>}
          {state.erreur && <div className="alerte alerte-bloquant">{state.erreur}</div>}
          {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}

          <BoutonImport actif={nombre > 0} />
        </form>
      </Carte>

      {CATEGORIES.map((categorie) => {
        const liste = documents.filter((doc) => doc.category === categorie.valeur);
        return (
          <Carte
            key={categorie.valeur}
            titre={categorie.libelle}
            action={
              <span className={`badge ${liste.length === 0 ? 'badge-danger' : 'badge-succes'}`}>
                {liste.length === 0 ? 'Manquant' : `${liste.length} pièce(s)`}
              </span>
            }
          >
            {liste.length === 0 ? (
              <p className="text-sm text-encre-500">Aucune pièce reçue.</p>
            ) : (
              <ul className="space-y-2">
                {liste.map((doc) => {
                  const badge = BADGE.get(doc.status);
                  return (
                    <li key={doc.id} className="rounded-xl border border-encre-100 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <a
                            href={`/api/fichiers/document/${doc.id}`}
                            target="_blank"
                            rel="noopener"
                            className="block truncate text-sm font-semibold text-encre-900 underline decoration-encre-300"
                          >
                            {doc.label ?? doc.fileName ?? 'Document'}
                          </a>
                          <p className="mt-0.5 text-xs text-encre-500">
                            {new Date(doc.createdAt).toLocaleDateString('fr-FR')}
                            {doc.mimeType === 'application/pdf' ? ' · PDF' : ' · Photo'}
                          </p>
                          {doc.reviewNote && <p className="mt-1 text-xs text-ambre-700">{doc.reviewNote}</p>}
                        </div>
                        <span className={`badge shrink-0 ${badge?.badge ?? 'badge-neutre'}`}>
                          {badge?.libelle ?? doc.status}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {STATUTS.filter(
                          (statut) =>
                            statut.valeur !== 'MANQUANT' &&
                            (peutControler || statut.valeur === 'RECU' || statut.valeur === 'A_VERIFIER'),
                        ).map((statut) => (
                          <button
                            key={statut.valeur}
                            type="button"
                            onClick={() => changer(doc.id, statut.valeur)}
                            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                              doc.status === statut.valeur
                                ? 'bg-encre-900 text-white'
                                : 'border border-encre-100 bg-white text-encre-500'
                            }`}
                          >
                            {statut.libelle}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="ml-auto rounded-full px-3 py-1.5 text-xs font-bold text-rubis-600"
                          onClick={() => startTransition(() => void supprimerDocument(opportuniteId, doc.id))}
                        >
                          Supprimer
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Carte>
        );
      })}
    </div>
  );
}
