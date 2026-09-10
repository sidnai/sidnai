import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite } from '@/lib/server/opportunites';
import { OngletsApresVente } from '@/components/onglets-apres-vente';
import { FormulaireVisite } from '@/components/formulaire-visite';
import { GaleriePhotos } from '@/components/galerie-photos';

export default async function PageVisite({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const visite = opportunite.visit;

  return (
    <div className="space-y-4">
      <OngletsApresVente opportuniteId={id} actif="visite" />

      <FormulaireVisite
        opportuniteId={id}
        valeurs={{
          outdoorUnitLocation: visite?.outdoorUnitLocation ?? null,
          outdoorUnitSupport: visite?.outdoorUnitSupport ?? null,
          outdoorUnitSupportNote: visite?.outdoorUnitSupportNote ?? null,
          accessConstraints: visite?.accessConstraints ?? null,
          pipeRoutingNotes: visite?.pipeRoutingNotes ?? null,
          comments: visite?.comments ?? null,
        }}
      />

      <GaleriePhotos
        opportuniteId={id}
        photos={(visite?.photos ?? []).map((photo) => ({
          id: photo.id,
          category: photo.category,
          caption: photo.caption,
          createdAt: photo.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
