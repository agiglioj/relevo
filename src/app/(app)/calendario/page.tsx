import type { Metadata } from 'next';
import { AppBar } from '@/componentes/AppBar';
import { exigirUnidad, textoUnidad } from '@/lib/datos';
import { cuandoFue } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { Suscripcion } from './Suscripcion';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Calendario · Relevo' };

// Calendario suscrito (S09): un enlace secreto que Google, Apple u Outlook leen solos cada pocas
// horas. El enlace se enseña una vez; si se pierde, se crea otro y el anterior deja de valer.
export default async function Calendario() {
  const ctx = await exigirUnidad();
  const sb = await clienteServidor();
  const { data } = await sb.from('calendarios').select('id,created_at,usado_en').is('revocado_en', null).order('created_at', { ascending: false });
  const activos = (data ?? []).map((c) => ({
    id: c.id as string,
    creado: cuandoFue(c.created_at, ctx.unidad.zona),
    usado: c.usado_en ? cuandoFue(c.usado_en, ctx.unidad.zona) : null,
  }));
  return (
    <>
      <AppBar title="Calendario" subtitle={textoUnidad(ctx.unidad)} />
      <main className={s.contenido}>
        <p className={s.texto}>Tus turnos publicados, en el calendario de tu móvil o de tu ordenador. Se actualizan solos cuando cambian.</p>
        <Suscripcion activos={activos} />
      </main>
    </>
  );
}
