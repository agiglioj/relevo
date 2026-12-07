import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { contexto } from '@/lib/datos';
import { clienteServidor } from '@/lib/supabase/servidor';
import { Navegacion } from './Navegacion';
import { Refrescar } from './Refrescar';
import { SinUnidad } from './SinUnidad';
import s from './app.module.css';

export const dynamic = 'force-dynamic';

export default async function LayoutApp({ children }: { children: ReactNode }) {
  const ctx = await contexto();
  if (!ctx) redirect('/entrar');
  if (!ctx.persona || !ctx.unidad) return <SinUnidad correo={ctx.correo} conFicha={!!ctx.persona} />;
  if (!ctx.consentido) redirect('/bienvenida');

  const sb = await clienteServidor();
  const [{ count: avisos }, { data: pendientes }] = await Promise.all([
    sb.from('avisos').select('id', { count: 'exact', head: true }).is('visto_en', null),
    sb.from('solicitudes').select('id,estado,solicitante_id').in('estado', ['pendiente_colega', 'pendiente_jefe']),
  ]);
  let cambios = 0;
  const lista = pendientes ?? [];
  if (lista.length) {
    const { data: partes } = await sb.from('partes').select('solicitud_id,recibe_id').in('solicitud_id', lista.map((p) => p.id));
    for (const p of lista) {
      if (p.estado === 'pendiente_colega' && p.solicitante_id !== ctx.persona.id && (partes ?? []).some((x) => x.solicitud_id === p.id && x.recibe_id === ctx.persona!.id)) cambios++;
      if (p.estado === 'pendiente_jefe' && ctx.gestiona) cambios++;
    }
  }
  return (
    <div className={s.marco}>
      {children}
      <Navegacion cambios={cambios} avisos={avisos ?? 0} />
      <Refrescar />
    </div>
  );
}
