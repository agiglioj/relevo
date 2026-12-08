import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeftRight } from 'lucide-react';
import { AppBar } from '@/componentes/AppBar';
import { EmptyState } from '@/componentes/Banner';
import { exigirUnidad, leerPersonas, leerTipos, textoUnidad } from '@/lib/datos';
import { cuandoFue, cuandoSera, fechaCorta, local } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { NOMBRE_SOLICITUD, type EstadoSolicitud, type TipoSolicitud } from '@/lib/turnos';
import { COLUMNAS_TURNO, nombreCompleto, type FilaTurno } from '@/lib/vista';
import type { TurnoRef } from '@/componentes/Solicitudes';
import { Bandeja, type SolicitudVista } from './Bandeja';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Cambios · Relevo' };

interface FilaSolicitud {
  id: string;
  tipo: TipoSolicitud;
  estado: EstadoSolicitud;
  solicitante_id: string;
  mensaje: string | null;
  motivo: string | null;
  caduca_en: string | null;
  created_at: string;
  resuelta_en: string | null;
}
interface FilaParte {
  solicitud_id: string;
  turno_id: string;
  inicio: string;
  fin: string;
  cede_id: string;
  recibe_id: string;
}

// Cambios (S04 y S13): lo que me piden, lo que he pedido y, si gestiono, lo que me toca aprobar.
export default async function Solicitudes({ searchParams }: { searchParams: Promise<{ enviada?: string }> }) {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  const yo = ctx.persona.id;
  const sb = await clienteServidor();
  const [{ data: sols }, personas, tipos] = await Promise.all([
    sb.from('solicitudes').select('id,tipo,estado,solicitante_id,mensaje,motivo,caduca_en,created_at,resuelta_en').order('created_at', { ascending: false }).limit(60),
    leerPersonas(sb),
    leerTipos(sb, u),
  ]);
  const lista = (sols ?? []) as FilaSolicitud[];
  const ids = lista.map((x) => x.id);
  const { data: partesData } = ids.length ? await sb.from('partes').select('solicitud_id,turno_id,inicio,fin,cede_id,recibe_id').in('solicitud_id', ids) : { data: [] };
  const partes = (partesData ?? []) as FilaParte[];
  const idsTurno = [...new Set(partes.map((p) => p.turno_id))];
  const { data: turnosData } = idsTurno.length ? await sb.from('turnos').select(COLUMNAS_TURNO).in('id', idsTurno) : { data: [] };
  const turnos = new Map(((turnosData ?? []) as FilaTurno[]).map((t) => [t.id, t]));
  const tipo = new Map(tipos.map((t) => [t.id, t]));
  const nombre = (id: string) => {
    const p = personas.find((x) => x.id === id);
    return p ? nombreCompleto(p) : 'Alguien';
  };
  const ref = (pa: FilaParte | undefined): TurnoRef | undefined => {
    if (!pa) return undefined;
    const t = turnos.get(pa.turno_id);
    const tt = t ? tipo.get(t.tipo_turno_id) : undefined;
    const i = local(pa.inicio, u.zona);
    const f = local(pa.fin, u.zona);
    return { sigla: tt?.sigla ?? '?', color: tt?.color ?? 'gris', nombre: tt?.nombre ?? 'Turno', fecha: fechaCorta(i.fecha), horario: `${i.hora}–${f.hora}${f.fecha > i.fecha ? ' (+1)' : ''}` };
  };

  const vistas: SolicitudVista[] = lista.map((x) => {
    const ps = partes.filter((p) => p.solicitud_id === x.id);
    const participo = ps.some((p) => p.cede_id === yo || p.recibe_id === yo);
    const rol = x.solicitante_id === yo ? 'enviada' : participo ? 'recibida' : 'aprobar';
    const otro = ps.find((p) => p.cede_id !== x.solicitante_id)?.cede_id ?? ps.find((p) => p.recibe_id !== x.solicitante_id)?.recibe_id ?? null;
    const delSolicitante = ps.find((p) => p.cede_id === x.solicitante_id);
    const delOtro = ps.find((p) => p.cede_id !== x.solicitante_id);
    const miParte = ps.find((p) => p.cede_id === yo);
    const suParte = ps.find((p) => p.cede_id !== yo);
    const titulo =
      rol === 'aprobar'
        ? `${NOMBRE_SOLICITUD[x.tipo]} entre ${nombre(x.solicitante_id)} y ${otro ? nombre(otro) : 'otra persona'}`
        : `${NOMBRE_SOLICITUD[x.tipo]} con ${rol === 'enviada' ? (otro ? nombre(otro) : 'otra persona') : nombre(x.solicitante_id)}`;
    return {
      id: x.id,
      tipo: x.tipo,
      estado: x.estado,
      rol,
      titulo,
      meta: `${rol === 'enviada' ? 'Enviada' : 'Recibida'} ${cuandoFue(x.created_at, u.zona).toLocaleLowerCase('es-ES')}${x.caduca_en && (x.estado === 'pendiente_colega' || x.estado === 'pendiente_jefe') ? ` · caduca ${cuandoSera(x.caduca_en, u.zona)}` : ''}`,
      mio: rol === 'aprobar' ? ref(delSolicitante) : ref(miParte),
      suyo: rol === 'aprobar' ? ref(delOtro) : ref(suParte),
      etiquetaMio: rol === 'aprobar' ? `Entrega ${nombre(x.solicitante_id).split(' ')[0]}` : 'Entregas',
      etiquetaSuyo: rol === 'aprobar' ? `Entrega ${otro ? nombre(otro).split(' ')[0] : 'la otra persona'}` : 'Recibes',
      mensaje: x.mensaje ?? undefined,
      esperando: rol === 'enviada' && x.estado === 'pendiente_colega' && otro ? nombre(otro).split(' ')[0] : undefined,
      motivo: x.motivo ?? undefined,
      tramos:
        x.tipo === 'fraccionamiento'
          ? ps
              .filter((pa) => pa.recibe_id)
              .sort((a, b) => a.inicio.localeCompare(b.inicio))
              .map((pa) => {
                const i = local(pa.inicio, u.zona);
                const f = local(pa.fin, u.zona);
                return { horario: `${fechaCorta(i.fecha)} ${i.hora}–${f.hora}${f.fecha > i.fecha ? ' (+1)' : ''}`, persona: pa.recibe_id === yo ? 'Tú' : nombre(pa.recibe_id!) };
              })
          : undefined,
    };
  });
  const tocaResponder = vistas.filter((v) => (v.rol === 'recibida' && v.estado === 'pendiente_colega') || (v.rol === 'aprobar' && v.estado === 'pendiente_jefe' && ctx.gestiona));
  const enviadas = vistas.filter((v) => v.rol === 'enviada' && (v.estado === 'pendiente_colega' || v.estado === 'pendiente_jefe'));
  const enCurso = vistas.filter((v) => v.rol !== 'enviada' && (v.estado === 'pendiente_colega' || v.estado === 'pendiente_jefe') && !tocaResponder.includes(v));
  const hechas = vistas.filter((v) => v.estado !== 'pendiente_colega' && v.estado !== 'pendiente_jefe').slice(0, 20);
  const enviada = (await searchParams).enviada === '1';

  return (
    <>
      <AppBar title="Cambios" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <div className={s.acciones}>
          <Link className={`${s.botonEnlace} ${s.botonEnlacePrimario}`} href="/solicitudes/nueva">
            <ArrowLeftRight aria-hidden="true" /> Pedir un cambio
          </Link>
        </div>
        {vistas.length ? (
          <Bandeja tocaResponder={tocaResponder} enviadas={enviadas} enCurso={enCurso} hechas={hechas} recienEnviada={enviada} />
        ) : (
          <EmptyState icon={<ArrowLeftRight />} title="No hay cambios">
            Cuando propongas una permuta o alguien te proponga una, sale aquí.
          </EmptyState>
        )}
      </main>
    </>
  );
}
