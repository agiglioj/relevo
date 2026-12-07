import { redirect } from 'next/navigation';

// Enlace de los avisos de un turno libre: la lista, en esa oferta.
export default async function OfertaEnlace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(/^[0-9a-f-]{36}$/.test(id) ? `/ofertas#o-${id}` : '/ofertas');
}
