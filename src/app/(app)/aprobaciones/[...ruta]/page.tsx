import { redirect } from 'next/navigation';

export default async function Aprobacion({ params }: { params: Promise<{ ruta: string[] }> }) {
  const { ruta } = await params;
  const id = ruta.find((x) => /^[0-9a-f-]{36}$/.test(x));
  if (ruta[0] === 'ausencias') redirect(id ? `/ausencias#a-${id}` : '/ausencias');
  redirect(id ? `/solicitudes#s-${id}` : '/solicitudes');
}
