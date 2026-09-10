import { redirect } from 'next/navigation';

export default async function OpportuniteIndex({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/opportunites/${id}/client`);
}
