import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { conUnidad, contexto } from '@/lib/datos';
import { SinUnidad } from './SinUnidad';

export const metadata: Metadata = { title: 'Sin unidad · Relevo' };

// Adonde llega quien entra con un correo sin ficha, o con ficha y sin contrato vigente.
export default async function PaginaSinUnidad() {
  const ctx = await contexto();
  if (!ctx) redirect('/entrar');
  if (conUnidad(ctx)) redirect('/mi-horario');
  return <SinUnidad correo={ctx.correo} conFicha={!!ctx.persona} />;
}
