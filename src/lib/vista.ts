// De las filas de la base a lo que pintan las piezas: tipos de turno con su color y horario, los
// turnos agrupados por puesto (un turno partido es uno con sus tramos) y los nombres cortos.

import { horaMas, local, sumarDias } from './fechas';
import type { TipoCalendario, TurnoLeido } from './planilla';
import type { ColorTurno } from './turnos';

export interface FilaTipo {
  id: string;
  sigla: string;
  nombre: string;
  inicio_local: string;
  minutos: number;
  color: ColorTurno;
  activo: boolean;
  /** Minutos del pase de guardia que se pagan a quien cierra el turno. */
  minutos_pase: number;
}

export interface FilaTurno {
  id: string;
  tipo_turno_id: string;
  persona_id: string | null;
  persona_publicada_id: string | null;
  inicio: string;
  fin: string;
  estado: 'borrador' | 'publicado' | 'realizado' | 'fraccionado' | 'anulado';
  origen: string;
  turno_origen_id: string | null;
  updated_at: string;
}

export interface FilaPersona {
  id: string;
  nombre: string;
  apellidos: string;
  activo: boolean;
}

export const COLUMNAS_TURNO = 'id,tipo_turno_id,persona_id,persona_publicada_id,inicio,fin,estado,origen,turno_origen_id,updated_at';
export const COLUMNAS_TIPO = 'id,sigla,nombre,inicio_local,minutos,color,activo,minutos_pase';

/** Los tipos de turno como los pinta Relevo, del más largo al más corto (la guardia primero). */
export function tiposCalendario(tipos: FilaTipo[]): TipoCalendario[] {
  return [...tipos]
    .filter((t) => t.activo)
    .sort((a, b) => b.minutos - a.minutos || a.sigla.localeCompare(b.sigla))
    .map((t) => {
      const inicio = t.inicio_local.slice(0, 5);
      return { tipo: t.id, sigla: t.sigla, nombre: t.nombre, color: t.color, inicio, fin: horaMas(inicio, t.minutos), destacado: t.minutos >= 1440 };
    });
}

export interface TramoVista {
  id: string;
  personaId: string | null;
  inicioIso: string;
  finIso: string;
  inicio: string;
  fin: string;
  /** Acaba otro día que el del turno. */
  diaSiguiente: boolean;
  estado: FilaTurno['estado'];
  origen: string;
}

export interface TurnoLogico {
  /** Id del turno entero (el original si va partido). */
  puesto: string;
  tipo: string;
  fecha: string;
  estado: 'borrador' | 'publicado' | 'realizado';
  partido: boolean;
  tramos: TramoVista[];
}

/**
 * Agrupa los turnos vivos por puesto: un turno partido (el original queda «fraccionado») se
 * enseña como uno, con la fecha y el tipo del original y un tramo por cada parte. Si quien mira
 * no ve ningún tramo (borradores ajenos), el turno no sale.
 */
export function turnosLogicos(filas: FilaTurno[], zona: string): TurnoLogico[] {
  const porId = new Map(filas.map((f) => [f.id, f]));
  const grupos = new Map<string, FilaTurno[]>();
  for (const f of filas) {
    if (!['borrador', 'publicado', 'realizado'].includes(f.estado)) continue;
    const clave = f.turno_origen_id ?? f.id;
    grupos.set(clave, [...(grupos.get(clave) ?? []), f]);
  }
  const salida: TurnoLogico[] = [];
  for (const [puesto, partes] of grupos) {
    const original = porId.get(puesto) ?? partes[0];
    const fecha = local(original.inicio, zona).fecha;
    const tramos = [...partes]
      .sort((a, b) => a.inicio.localeCompare(b.inicio))
      .map((p) => {
        const i = local(p.inicio, zona);
        const f = local(p.fin, zona);
        return {
          id: p.id,
          personaId: p.persona_id,
          inicioIso: p.inicio,
          finIso: p.fin,
          inicio: i.hora,
          fin: f.hora,
          diaSiguiente: f.fecha > fecha,
          estado: p.estado,
          origen: p.origen,
        };
      });
    const estado = tramos.some((t) => t.estado === 'realizado')
      ? 'realizado'
      : tramos.some((t) => t.estado === 'publicado')
        ? 'publicado'
        : 'borrador';
    salida.push({ puesto, tipo: original.tipo_turno_id, fecha, estado, partido: original.estado === 'fraccionado' || partes.some((p) => p.turno_origen_id), tramos });
  }
  return salida.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tramos[0].inicioIso.localeCompare(b.tramos[0].inicioIso));
}

/** Los turnos de cada día como los lee el calendario del mes (con el nombre corto de cada persona). */
export function porDia(logicos: TurnoLogico[], nombre: (id: string | null) => string | null): Map<string, TurnoLeido[]> {
  const m = new Map<string, TurnoLeido[]>();
  for (const t of logicos) {
    const leido: TurnoLeido = {
      id: t.puesto,
      tipo: t.tipo,
      tramos: t.tramos.map((tr) => ({ persona: nombre(tr.personaId), franjas: [], inicio: tr.inicio, fin: tr.fin, diaSiguiente: tr.diaSiguiente })),
    };
    m.set(t.fecha, [...(m.get(t.fecha) ?? []), leido]);
  }
  return m;
}

/**
 * Cómo se nombra a cada persona en el cuadrante: por su primer apellido, como en la planilla, y
 * con la inicial del nombre si dos comparten apellido.
 */
export function nombresCortos(personas: FilaPersona[]): Map<string, string> {
  const primero = (p: FilaPersona) => p.apellidos.trim().split(/\s+/)[0] ?? p.apellidos;
  const cuenta = new Map<string, number>();
  for (const p of personas) cuenta.set(primero(p), (cuenta.get(primero(p)) ?? 0) + 1);
  return new Map(personas.map((p) => [p.id, (cuenta.get(primero(p)) ?? 0) > 1 ? `${p.nombre.charAt(0)}. ${primero(p)}` : primero(p)]));
}

export function nombreCompleto(p: Pick<FilaPersona, 'nombre' | 'apellidos'>): string {
  return `${p.nombre} ${p.apellidos}`;
}

/** Duración en texto corto: «24 h», «6 h», «7 h 30 min». */
export function duracion(inicioIso: string, finIso: string): string {
  const min = Math.round((new Date(finIso).getTime() - new Date(inicioIso).getTime()) / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Los días de una semana de lunes a domingo, para recorrer un rango. */
export function diasEntre(desde: string, hasta: string): string[] {
  const dias: string[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) dias.push(f);
  return dias;
}
