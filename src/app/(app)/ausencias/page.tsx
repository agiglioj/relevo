import type { Metadata } from 'next';
import { ListaAusencias, type AusenciaVista, type EstadoAusencia } from '@/componentes/Ausencias';
import { COMO_AUSENCIA, type TurnoEnFechas } from '@/lib/ausencias';
import { exigirUnidad, leerPersonas, leerTipos, leerTurnos } from '@/lib/datos';
import { diasDe, fechaCorta, hoy, local, rangoFechas, sumarDias } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import type { TipoAusencia } from '@/lib/turnos';
import { nombreCompleto, type FilaTurno } from '@/lib/vista';
import { BotonesAusencia, NuevaAusencia } from './AusenciasCliente';
import s from '../app.module.css';
import { Barra } from '../Barra';

export const metadata: Metadata = { title: 'Ausencias · Relevo' };

interface FilaAusencia {
  id: string;
  persona_id: string;
  tipo: TipoAusencia;
  detalle: string | null;
  inicio: string;
  fin: string;
  estado: EstadoAusencia;
}

const BLOQUEA: TipoAusencia[] = ['no_disponible', 'vacaciones', 'permiso', 'reduccion'];

function nTurnos(n: number): string {
  return n === 1 ? '1 turno' : `${n} turnos`;
}

// Ausencias (S07, S15): avisar de una baja, un curso o lo que sea; pedir vacaciones o un permiso. El
// jefe aprueba lo que espera su visto bueno, ve las del equipo y puede registrar una por otra persona.
export default async function Ausencias() {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  const yo = ctx.persona.id;
  const sb = await clienteServidor();
  const hoyU = hoy(u.zona);
  const ahora = new Date();
  const [{ data: mias }, tipos, filasMias] = await Promise.all([
    sb.from('ausencias').select('id,persona_id,tipo,detalle,inicio,fin,estado').eq('persona_id', yo).order('inicio', { ascending: false }).limit(30),
    leerTipos(sb, u),
    leerTurnos(sb, u, sumarDias(hoyU, -1), sumarDias(hoyU, 400), yo),
  ]);
  const sigla = new Map(tipos.map((t) => [t.id, t.sigla]));
  // En una unidad con jornada ordinaria (la mañana de un hospital público) se piden días de reducción.
  const conReduccion = tipos.some((t) => t.ordinario && t.activo);
  const enFechas = (t: FilaTurno): TurnoEnFechas => {
    const i = local(t.inicio, u.zona);
    const f = local(t.fin, u.zona);
    return { inicioIso: t.inicio, finIso: t.fin, etiqueta: `${fechaCorta(i.fecha)} · ${sigla.get(t.tipo_turno_id) ?? 'Turno'} ${i.hora}–${f.hora}${f.fecha > i.fecha ? ' (+1)' : ''}` };
  };
  const vivos = (filas: FilaTurno[]) => filas.filter((t) => (t.estado === 'publicado' || t.estado === 'borrador') && t.persona_id && Date.parse(t.fin) > ahora.getTime());
  const misTurnos = vivos(filasMias).filter((t) => t.persona_id === yo).map(enFechas);

  const cruces = (a: FilaAusencia, turnos: TurnoEnFechas[]) => turnos.filter((t) => Date.parse(t.inicioIso) < Date.parse(a.fin) && Date.parse(t.finIso) > Date.parse(a.inicio)).length;
  const vista = (a: FilaAusencia, turnos: TurnoEnFechas[], persona?: string): AusenciaVista => {
    const { desde, hasta } = diasDe(a.inicio, a.fin, u.zona);
    const n = cruces(a, turnos);
    const suyo = persona ? 'su' : 'tu';
    let texto: string | undefined;
    if (n && a.estado === 'aprobada' && BLOQUEA.includes(a.tipo)) texto = `${nTurnos(n)} por cubrir`;
    else if (n && a.estado === 'aprobada') texto = `Se cruza con ${nTurnos(n)}: ${n === 1 ? 'sigue' : 'siguen'} a ${suyo} nombre`;
    else if (n && a.estado === 'solicitada') texto = `${persona ? 'Tiene' : 'Tienes'} ${nTurnos(n)} en esas fechas`;
    return {
      id: a.id,
      tipo: COMO_AUSENCIA[a.tipo].etiqueta,
      fechas: rangoFechas(desde, hasta),
      detalle: a.detalle,
      estado: a.estado,
      persona,
      turnos: texto,
    };
  };
  const propias = ((mias ?? []) as FilaAusencia[]).map((a) => vista(a, misTurnos));

  let pendientes: AusenciaVista[] = [];
  let delEquipo: AusenciaVista[] = [];
  let miembros: Array<{ id: string; nombre: string }> = [];
  let turnosEquipo: Record<string, TurnoEnFechas[]> = {};
  if (ctx.gestiona) {
    const [{ data: otras }, personas, filasEquipo, { data: contratos }] = await Promise.all([
      sb
        .from('ausencias')
        .select('id,persona_id,tipo,detalle,inicio,fin,estado')
        .neq('persona_id', yo)
        .in('estado', ['solicitada', 'aprobada'])
        .gt('fin', new Date(ahora.getTime() - 86_400_000).toISOString())
        .order('inicio')
        .limit(200),
      leerPersonas(sb),
      leerTurnos(sb, u, sumarDias(hoyU, -1), sumarDias(hoyU, 400)),
      sb.from('contratos').select('persona_id').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId),
    ]);
    const nombre = new Map(personas.map((p) => [p.id, nombreCompleto(p)]));
    turnosEquipo = {};
    for (const t of vivos(filasEquipo)) (turnosEquipo[t.persona_id!] ??= []).push(enFechas(t));
    const filas = (otras ?? []) as FilaAusencia[];
    pendientes = filas.filter((a) => a.estado === 'solicitada').map((a) => vista(a, turnosEquipo[a.persona_id] ?? [], nombre.get(a.persona_id) ?? 'Alguien'));
    delEquipo = filas.filter((a) => a.estado === 'aprobada').map((a) => vista(a, turnosEquipo[a.persona_id] ?? [], nombre.get(a.persona_id) ?? 'Alguien'));
    const ids = new Set((contratos ?? []).map((k) => k.persona_id as string));
    miembros = personas.filter((p) => ids.has(p.id) && p.activo).map((p) => ({ id: p.id, nombre: nombreCompleto(p) })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  return (
    <>
      <Barra title="Ausencias" />
      <main className={s.contenido}>
        <p className={s.suave}>
          Una baja, un curso o un congreso entran solos. La baja deja tus turnos por cubrir, avisa a tu jefe y, mientras dura, nadie te puede poner turnos; un curso solo avisa del cruce y el turno sigue a tu nombre. {conReduccion ? 'Las vacaciones, los permisos y los días de reducción de jornada' : 'Las vacaciones y los permisos'} los aprueba tu jefe y, aprobados, funcionan como la baja.
        </p>
        <NuevaAusencia
          hoy={hoyU}
          zona={u.zona}
          entidad={ctx.persona.entidadId}
          misTurnos={misTurnos}
          miembros={ctx.gestiona ? miembros.filter((m) => m.id !== yo) : undefined}
          turnosEquipo={turnosEquipo}
          conReduccion={conReduccion}
        />

        {ctx.gestiona ? (
          <section className={s.seccion} aria-labelledby="pendientes">
            <h2 id="pendientes" className={s.tituloSeccion}>
              Para aprobar
            </h2>
            <ListaAusencias ausencias={pendientes} vacio="Nada pendiente de aprobar" acciones={(a) => <BotonesAusencia id={a.id} />} />
          </section>
        ) : null}

        {ctx.gestiona ? (
          <section className={s.seccion} aria-labelledby="equipo">
            <h2 id="equipo" className={s.tituloSeccion}>
              Del equipo, en vigor o por delante
            </h2>
            <ListaAusencias ausencias={delEquipo} vacio="Nadie del equipo tiene ausencias por delante" />
          </section>
        ) : null}

        <section className={s.seccion} aria-labelledby="mias">
          <h2 id="mias" className={s.tituloSeccion}>
            Las tuyas
          </h2>
          <ListaAusencias ausencias={propias} vacio="No tienes ausencias registradas" />
        </section>
      </main>
    </>
  );
}
