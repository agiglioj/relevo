// Lo que leen las páginas de una unidad que reparte las guardias según lo que pide cada uno: las
// personas con contrato en el mes, lo que pide cada una, sus reducciones de jornada y sus días de
// reducción. Lee con la sesión de quien mira: cada uno ve lo suyo y quien gestiona, lo del equipo.

import type { Base } from './supabase/base';
import type { Unidad } from './datos';
import { fechaConAnio, instante, local, primerDia, sumarDias } from './fechas';
import { nombreCompleto, type FilaPersona } from './vista';

export interface FilaPeticionLeida {
  persona_id: string;
  periodo: number;
  guardias_min: number;
  guardias_max: number;
  nota: string | null;
}

export interface FilaReduccionLeida {
  persona_id: string;
  porcentaje: number;
  desde: string;
  hasta: string;
}

/** Las personas con contrato en la unidad en algún día del mes, por nombre. */
export async function equipoDelMes(sb: Base, u: Unidad, personas: FilaPersona[], desde: string, hasta: string): Promise<Array<{ id: string; nombre: string }>> {
  const { data } = await sb.from('contratos').select('persona_id,vigente_desde,vigente_hasta').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId);
  const ids = new Set(
    (data ?? []).filter((k) => (!k.vigente_desde || k.vigente_desde <= hasta) && (!k.vigente_hasta || k.vigente_hasta >= desde)).map((k) => k.persona_id as string),
  );
  return personas
    .filter((p) => ids.has(p.id) && p.activo)
    .map((p) => ({ id: p.id, nombre: nombreCompleto(p) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/** Lo que pide cada persona en cada mes de un año (lo que puede ver quien mira). */
export async function peticionesDelAnio(sb: Base, u: Unidad, anio: number): Promise<FilaPeticionLeida[]> {
  const { data } = await sb
    .from('peticiones')
    .select('persona_id,periodo,guardias_min,guardias_max,nota')
    .eq('nodo_id', u.nodoId)
    .eq('estamento_id', u.estamentoId)
    .eq('ejercicio', anio);
  return (data ?? []) as FilaPeticionLeida[];
}

/**
 * Desde qué mes vale lo anual de un año: el primer mes que todavía no ha empezado, o el que se
 * mira si ya empezó. Lo anual no cambia lo de los meses ya empezados, que ya tienen su propuesta
 * y su cuenta.
 */
export function primerMesAnual(anio: number, mes: number, hoy: string): number {
  let primero = 13;
  for (let m = 1; m <= 12; m++) {
    if (primerDia(anio, m) > hoy) {
      primero = m;
      break;
    }
  }
  return Math.min(mes, primero);
}

/** Si una persona pide lo mismo en cada mes desde el primero de lo anual hasta diciembre. */
export function pideLoMismoCadaMes(filas: FilaPeticionLeida[], personaId: string, desde: number): boolean {
  const suyas = filas.filter((f) => f.persona_id === personaId);
  const primera = suyas.find((f) => f.periodo === desde);
  if (!primera) return false;
  for (let m = desde; m <= 12; m++) {
    const f = suyas.find((x) => x.periodo === m);
    if (!f || f.guardias_min !== primera.guardias_min || f.guardias_max !== primera.guardias_max) return false;
  }
  return true;
}

/** Las reducciones que se cruzan con unas fechas (las que puede ver quien mira). */
export async function reduccionesEntre(sb: Base, desde: string, hasta: string, personaId?: string): Promise<FilaReduccionLeida[]> {
  let q = sb.from('reducciones').select('persona_id,porcentaje,desde,hasta').lte('desde', hasta).gte('hasta', desde).order('desde');
  if (personaId) q = q.eq('persona_id', personaId);
  const { data } = await q;
  return ((data ?? []) as FilaReduccionLeida[]).map((r) => ({ ...r, porcentaje: Number(r.porcentaje) }));
}

/** «para todo 2027», «en enero de 2027» o «del 1 de marzo al 31 de diciembre de 2027». */
export function textoPeriodo(desde: string, hasta: string): string {
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2] = hasta.split('-').map(Number);
  const finDeMes = sumarDias(hasta, 1).endsWith('-01');
  if (desde === `${a1}-01-01` && hasta === `${a1}-12-31`) return `para todo ${a1}`;
  if (d1 === 1 && finDeMes && a1 === a2 && m1 === m2) return `en ${fechaConAnio(desde).replace(/^1 de /, '')}`;
  const ini = a1 === a2 ? fechaConAnio(desde).replace(/ de \d{4}$/, '') : fechaConAnio(desde);
  return `del ${ini} al ${fechaConAnio(hasta)}`;
}

/** Los días de reducción del mes de cada persona: los aprobados y los que esperan. */
export async function diasDeReduccion(
  sb: Base,
  zona: string,
  desde: string,
  hasta: string,
  personaId?: string,
): Promise<Map<string, { aprobados: string[]; pendientes: string[] }>> {
  let q = sb
    .from('ausencias')
    .select('persona_id,inicio,fin,estado')
    .eq('tipo', 'reduccion')
    .in('estado', ['aprobada', 'solicitada'])
    .lt('inicio', instante(sumarDias(hasta, 1), '00:00', zona))
    .gt('fin', instante(desde, '00:00', zona));
  if (personaId) q = q.eq('persona_id', personaId);
  const { data } = await q;
  const m = new Map<string, { aprobados: string[]; pendientes: string[] }>();
  for (const a of data ?? []) {
    const r = m.get(a.persona_id) ?? { aprobados: [], pendientes: [] };
    const fin = Date.parse(a.fin);
    for (let d = local(a.inicio, zona).fecha; Date.parse(instante(d, '00:00', zona)) < fin; d = sumarDias(d, 1)) {
      if (d < desde || d > hasta) continue;
      (a.estado === 'aprobada' ? r.aprobados : r.pendientes).push(d);
    }
    m.set(a.persona_id, r);
  }
  for (const r of m.values()) {
    r.aprobados.sort();
    r.pendientes.sort();
  }
  return m;
}
