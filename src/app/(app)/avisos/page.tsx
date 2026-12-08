import type { Metadata } from 'next';
import { Bell } from 'lucide-react';
import { AppBar } from '@/componentes/AppBar';
import { EmptyState } from '@/componentes/Banner';
import type { AvisoVista, TipoAvisoApp } from '@/componentes/Avisos';
import { exigirUnidad, textoUnidad } from '@/lib/datos';
import { cuandoFue } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { ListaDeAvisos } from './ListaDeAvisos';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Avisos · Relevo' };

const TIPO: Record<string, TipoAvisoApp> = {
  cuadrante: 'cuadrante',
  turno: 'cuadrante',
  festivos: 'cuadrante',
  por_aprobar: 'por_aprobar',
  ausencia: 'por_aprobar',
  permuta: 'solicitud',
  traspaso: 'solicitud',
  fraccionamiento: 'solicitud',
  solicitud: 'resultado',
  oferta: 'oferta',
  por_cambiar: 'por_cambiar',
};

/** Los enlaces que guarda la base, llevados a las pantallas que ya existen. */
function destino(enlace: string | null): string | undefined {
  if (!enlace) return undefined;
  const sol = /^\/(?:solicitudes|aprobaciones)\/([0-9a-f-]{36})/.exec(enlace);
  if (sol) return `/solicitudes#s-${sol[1]}`;
  if (enlace.startsWith('/aprobaciones')) return '/solicitudes';
  if (enlace.startsWith('/ofertas')) return '/cuadrante';
  if (enlace.startsWith('/mis-ausencias')) return '/mi-horario';
  return enlace;
}

export default async function Avisos() {
  const ctx = await exigirUnidad();
  const sb = await clienteServidor();
  const { data } = await sb.from('avisos').select('id,tipo,asunto,cuerpo,enlace,visto_en,created_at').order('created_at', { ascending: false }).limit(60);
  const avisos: AvisoVista[] = (data ?? []).map((a) => ({
    id: a.id,
    tipo: TIPO[a.tipo] ?? 'resultado',
    texto: a.cuerpo ? `${a.asunto}. ${a.cuerpo}` : a.asunto,
    cuando: cuandoFue(a.created_at, ctx.unidad.zona),
    leido: !!a.visto_en,
    href: destino(a.enlace),
  }));
  return (
    <>
      <AppBar title="Avisos" subtitle={textoUnidad(ctx.unidad)} />
      <main className={s.contenido}>
        {avisos.length ? (
          <ListaDeAvisos avisos={avisos} />
        ) : (
          <EmptyState icon={<Bell />} title="Sin avisos">
            Aquí llegan los cambios del cuadrante y de tus solicitudes.
          </EmptyState>
        )}
      </main>
    </>
  );
}
