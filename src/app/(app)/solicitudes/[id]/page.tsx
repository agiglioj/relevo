import { redirect } from 'next/navigation';

// Los avisos enlazan a /solicitudes/<id>: la solicitud está en la bandeja.
export default async function Solicitud({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/solicitudes#s-${id}`);
}
