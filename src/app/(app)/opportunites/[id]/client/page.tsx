import { getSessionUser } from '@/lib/auth/session';
import { chargerOpportunite, etapesCompletes } from '@/lib/server/opportunites';
import { Progression } from '@/components/progression';
import { FormulaireClient } from '@/components/formulaire-client';
import { enregistrerClient } from '../../actions';

export default async function PageClient({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await getSessionUser())!;
  const opportunite = await chargerOpportunite(id, user);
  const { customer, property } = opportunite;

  const chantierDiffere =
    property.addressLine1 !== customer.addressLine1 || property.postalCode !== customer.postalCode;

  const action = enregistrerClient.bind(null, id);

  return (
    <div>
      <Progression opportuniteId={id} etapeCourante="CLIENT" etapesCompletes={etapesCompletes(opportunite)} />
      <FormulaireClient
        action={action}
        libelleBouton="Continuer vers le logement"
        valeurs={{
          civility: customer.civility,
          firstName: customer.firstName,
          lastName: customer.lastName,
          phone: customer.phone,
          email: customer.email,
          addressLine1: customer.addressLine1,
          addressLine2: customer.addressLine2,
          postalCode: customer.postalCode,
          city: customer.city,
          siteAddressLine1: property.addressLine1,
          sitePostalCode: property.postalCode,
          siteCity: property.city,
          siteDiffere: chantierDiffere,
        }}
      />
    </div>
  );
}
