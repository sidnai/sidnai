import { requireUser } from '@/lib/auth/session';
import { chargerOpportunite, devisCourant } from '@/lib/server/opportunites';
import { can } from '@/lib/auth/rbac';
import { OngletsApresVente } from '@/components/onglets-apres-vente';
import { ChecklistDocuments } from '@/components/checklist-documents';

export default async function PageDocuments({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const opportunite = await chargerOpportunite(id, user);
  const { version } = devisCourant(opportunite);
  const signe = Boolean(version?.signature);

  return (
    <div className="space-y-4">
      <OngletsApresVente opportuniteId={id} actif="documents" />

      {!signe && (
        <div className="alerte alerte-info">
          Les pièces administratives sont collectées après l'accord du client. Elles ne sont pas nécessaires pour
          obtenir le calcul commercial ni pour éditer le devis.
        </div>
      )}

      <ChecklistDocuments
        opportuniteId={id}
        peutControler={can(user.role, 'document:review')}
        documents={opportunite.documents.map((doc) => ({
          id: doc.id,
          category: doc.category,
          status: doc.status,
          label: doc.label,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          reviewNote: doc.reviewNote,
          createdAt: doc.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
