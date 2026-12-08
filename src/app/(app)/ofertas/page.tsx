import type { Metadata } from 'next';
import { Hand } from 'lucide-react';
import { AppBar } from '@/componentes/AppBar';
import { EmptyState } from '@/componentes/Banner';
import { exigirUnidad, leerPersonas, leerTipos, textoUnidad } from '@/lib/datos';
import { fechaLargaMayuscula, local } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import { Oferta, type OfertaVista } from './Oferta';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Turnos libres · Relevo' };

interface FilaOferta {
  id: string;
  turno_id: string;
  estado: 'abierta' | 'asignada' | 'cerrada' | 'anulada';
  alcance: 'abierta' | 'dirigida';
  asignada_a: string | null;
  created_at: string;
}

// Turnos libres (S06): un turno que quedó sin nadie y está abierto a quien quiera hacerlo. Cada
// uno se apunta con la hora exacta; quien gestiona ve cómo se llena y elige a quién se lo da.
export default async function Ofertas() {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  const yo = ctx.persona.id;
  const sb = await clienteServidor();
  const [{ data: ofertas }, tipos, personas] = await Promise.all([
    sb.from('ofertas').select('id,turno_id,estado,alcance,asignada_a,created_at').eq('nodo_id', u.nodoId).in('estado', ['abierta', 'asignada']).order('created_at', { ascending: false }).limit(40),
    leerTipos(sb, u),
    leerPersonas(sb),
  ]);
  const filas = (ofertas ?? []) as FilaOferta[];
  const ids = filas.map((o) => o.id);
  const [{ data: turnos }, { data: intereses }] = await Promise.all([
    filas.length ? sb.from('turnos').select('id,inicio,fin,tipo_turno_id').in('id', filas.map((o) => o.turno_id)) : Promise.resolve({ data: [] }),
    ids.length ? sb.from('intereses').select('oferta_id,persona_id,estado,marcado_en').in('oferta_id', ids).order('marcado_en') : Promise.resolve({ data: [] }),
  ]);
  const tipo = new Map(tipos.map((t) => [t.id, t]));
  const nombre = (id: string | null) => {
    const p = id ? personas.find((x) => x.id === id) : undefined;
    return p ? nombreCompleto(p) : 'Alguien';
  };
  const ahora = Date.now();
  const vistas: OfertaVista[] = filas.flatMap((o) => {
    const t = (turnos ?? []).find((x) => x.id === o.turno_id);
    if (!t) return [];
    const tt = tipo.get(t.tipo_turno_id as string);
    const i = local(t.inicio as string, u.zona);
    const f = local(t.fin as string, u.zona);
    const suyos = (intereses ?? []).filter((x) => x.oferta_id === o.id);
    const mio = suyos.find((x) => x.persona_id === yo && x.estado === 'activo');
    // Una oferta asignada solo se enseña unos días, para que se vea a quién fue.
    if (o.estado === 'asignada' && Date.parse(t.fin as string) < ahora) return [];
    return [
      {
        id: o.id,
        sigla: tt?.sigla ?? '?',
        color: tt?.color ?? 'gris',
        nombre: tt?.nombre ?? 'Turno',
        fecha: fechaLargaMayuscula(i.fecha),
        horario: `${i.hora}–${f.hora}${f.fecha > i.fecha ? ' +1' : ''}`,
        alcance: o.alcance === 'abierta' ? 'Todo el equipo' : 'Solo para algunas personas',
        abierta: o.estado === 'abierta',
        asignadaA: o.asignada_a ? (o.asignada_a === yo ? 'ti' : nombre(o.asignada_a)) : undefined,
        apuntadoA: mio ? local(mio.marcado_en as string, u.zona).hora + ':' + new Date(mio.marcado_en as string).toISOString().slice(17, 19) : undefined,
        interesados: ctx.gestiona
          ? suyos
              .filter((x) => x.estado === 'activo' || x.estado === 'elegido')
              .map((x) => ({
                id: x.persona_id as string,
                nombre: nombre(x.persona_id as string),
                hora: `${local(x.marcado_en as string, u.zona).hora}:${new Date(x.marcado_en as string).toISOString().slice(17, 19)}`,
                elegido: x.estado === 'elegido',
              }))
          : undefined,
      },
    ];
  });
  const abiertas = vistas.filter((v) => v.abierta);
  const asignadas = vistas.filter((v) => !v.abierta);
  return (
    <>
      <AppBar title="Turnos libres" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <p className={s.suave}>
          {ctx.gestiona
            ? 'Cada persona se apunta con la hora exacta. Aquí ves quién se apuntó y a qué hora, y eliges a quién se lo das.'
            : 'Si puedes hacer uno, apúntate: queda la hora exacta y el jefe decide a quién se lo da.'}
        </p>
        {abiertas.length ? (
          <ul className={s.lista}>
            {abiertas.map((v) => (
              <li key={v.id} id={`o-${v.id}`}>
                <Oferta v={v} gestiona={ctx.gestiona} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Hand />} title="No hay turnos libres">
            Cuando se libere un turno, te llega el aviso y sale aquí.
          </EmptyState>
        )}
        {asignadas.length ? (
          <section className={s.seccion} aria-labelledby="asignadas">
            <h2 id="asignadas" className={s.tituloSeccion}>
              Ya asignados
            </h2>
            <ul className={s.lista}>
              {asignadas.map((v) => (
                <li key={v.id} id={`o-${v.id}`}>
                  <Oferta v={v} gestiona={false} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
    </>
  );
}
