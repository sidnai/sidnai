'use client';

import { useActionState, useRef, useState, useTransition } from 'react';
import { useFormStatus } from 'react-dom';
import type { EtatFormulaire } from '@/app/(app)/opportunites/actions';
import { ajouterPhotos, supprimerPhoto } from '@/app/(app)/opportunites/[id]/visite/actions';
import { Carte } from '@/components/ui';
import { CATEGORIES_PHOTO } from '@/lib/categories';

interface Photo {
  id: string;
  category: string;
  caption: string | null;
  createdAt: string;
}

function BoutonEnvoi({ actif }: { actif: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-principal btn-large" disabled={pending || !actif}>
      {pending ? 'Envoi…' : 'Ajouter les photos'}
    </button>
  );
}

export function GaleriePhotos({ opportuniteId, photos }: { opportuniteId: string; photos: Photo[] }) {
  const action = ajouterPhotos.bind(null, opportuniteId);
  const [state, formAction] = useActionState<EtatFormulaire, FormData>(action, {});
  const [nombre, setNombre] = useState(0);
  const [, startTransition] = useTransition();
  const appareil = useRef<HTMLInputElement>(null);
  const fichiers = useRef<HTMLInputElement>(null);

  const parCategorie = CATEGORIES_PHOTO.map((categorie) => ({
    ...categorie,
    photos: photos.filter((p) => p.category === categorie.valeur),
  })).filter((groupe) => groupe.photos.length > 0);

  return (
    <div className="space-y-4">
      <Carte titre={`Photos du chantier (${photos.length})`}>
        <form action={formAction} className="space-y-4">
          <label className="block">
            <span className="etiquette">Catégorie</span>
            <select name="category" className="champ" defaultValue="EMPLACEMENT_GROUPE_EXTERIEUR">
              {CATEGORIES_PHOTO.map((categorie) => (
                <option key={categorie.valeur} value={categorie.valeur}>
                  {categorie.libelle}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="etiquette">Commentaire</span>
            <input name="caption" maxLength={200} className="champ" placeholder="Facultatif" />
          </label>

          {/* Deux entrées distinctes : l'appareil photo (capture directe sur
              iPhone) et l'import depuis Fichiers / iCloud / pellicule. */}
          <input
            ref={appareil}
            type="file"
            name="photos"
            accept="image/*"
            capture="environment"
            multiple
            hidden
            onChange={(event) => setNombre(event.target.files?.length ?? 0)}
          />
          <input
            ref={fichiers}
            type="file"
            name="photos"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => setNombre(event.target.files?.length ?? 0)}
          />

          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-secondaire" onClick={() => appareil.current?.click()}>
              Prendre une photo
            </button>
            <button type="button" className="btn btn-secondaire" onClick={() => fichiers.current?.click()}>
              Importer
            </button>
          </div>

          {nombre > 0 && <p className="text-sm font-semibold text-menthe-700">{nombre} fichier(s) prêt(s).</p>}

          {state.erreur && <div className="alerte alerte-bloquant">{state.erreur}</div>}
          {state.succes && <div className="alerte alerte-succes">{state.succes}</div>}

          <BoutonEnvoi actif={nombre > 0} />
        </form>
      </Carte>

      {parCategorie.map((groupe) => (
        <Carte key={groupe.valeur} titre={`${groupe.libelle} (${groupe.photos.length})`}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {groupe.photos.map((photo) => (
              <figure key={photo.id} className="overflow-hidden rounded-xl border border-encre-100">
                <a href={`/api/fichiers/photo/${photo.id}`} target="_blank" rel="noopener">
                  {/* Servie par une route authentifiée, jamais depuis un bucket public. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/fichiers/photo/${photo.id}`}
                    alt={photo.caption ?? groupe.libelle}
                    className="h-32 w-full bg-encre-50 object-cover"
                    loading="lazy"
                  />
                </a>
                <figcaption className="flex items-center justify-between gap-2 p-2">
                  <span className="min-w-0 truncate text-xs text-encre-500">{photo.caption ?? '—'}</span>
                  <button
                    type="button"
                    aria-label="Supprimer la photo"
                    className="shrink-0 text-xs font-bold text-rubis-600"
                    onClick={() => startTransition(() => void supprimerPhoto(opportuniteId, photo.id))}
                  >
                    ✕
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        </Carte>
      ))}
    </div>
  );
}
