// El equipo de la unidad y la ficha de horas de cada persona, para quien gestiona: lo asignado,
// lo realizado y la jornada de cada mes, el saldo del año y los apuntes del jefe.

import type { Base } from '@/lib/supabase/base';
import type { ContextoConUnidad } from './datos';
import { datosDelMes, leerPersonas, leerTipos } from './datos';
import { fechaConAnio, hoy, local, ultimoDia } from './fechas';
import {
  asignadasDelMes,
  asignadasPorMes,
  COLUMNAS_MOVIMIENTO,
  COLUMNAS_SALDO,
  jornadaDelMes,
  jornadaEntre,
  type ContratoJornada,
  type FilaMovimiento,
  type FilaSaldo,
  type TurnoHoras,
} from './horas';
import { clienteServidor } from './supabase/servidor';
import { nombreCompleto, type FilaPersona } from './vista';

export interface ContratoFicha extends ContratoJornada {
  id: string;
  nodo_id: string;
  estamento_id: string;
}

const COLUMNAS_CONTRATO = 'id,persona_id,nodo_id,estamento_id,jornada_minutos,jornada_periodo,vigente_desde,vigente_hasta';

/** Hasta dónde cuenta el saldo de un año: hoy si es el año en curso, el 31 de diciembre si ya pasó. */
export function corteDelAnio(anio: number, zona: string): string | null {
  const h = hoy(zona);
  if (`${anio}-01-01` > h) return null;
  return `${anio}-12-31` < h ? `${anio}-12-31` : h;
}

function textoCorte(corte: string, zona: string): string {
  return corte === hoy(zona) ? 'hoy' : `el ${fechaConAnio(corte).replace(/ de \d{4}$/, '')}`;
}

/** Saldo del año hasta el corte: lo que cuenta en jornada menos la jornada que tocaba. */
function saldoAnio(saldos: FilaSaldo[], contratos: ContratoJornada[], anio: number, corte: string): number {
  const mesCorte = Number(corte.slice(5, 7));
  const hecho = saldos.filter((s) => s.ejercicio === anio && s.periodo <= mesCorte).reduce((a, s) => a + s.minutos_jornada, 0);
  return hecho - jornadaEntre(contratos, `${anio}-01-01`, corte);
}

export interface PersonaEquipo {
  id: string;
  nombre: string;
  contrato: ContratoFicha | null;
  asignadas: number;
  realizadas: number;
  jornada: number;
  saldo: number | null;
}

/** Las personas con contrato en la unidad y estamento de quien mira, con sus horas del mes. */
export async function leerEquipo(ctx: ContextoConUnidad, anio: number, mes: number): Promise<{ personas: PersonaEquipo[]; corte: string | null }> {
  const u = ctx.unidad;
  const sb = await clienteServidor();
  const { data: enUnidad } = await sb.from('contratos').select(COLUMNAS_CONTRATO).eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId);
  const ids = [...new Set((enUnidad ?? []).map((k) => k.persona_id as string))];
  if (!ids.length) return { personas: [], corte: null };
  const [personas, { data: todos }, { data: saldos }, datos] = await Promise.all([
    leerPersonas(sb),
    sb.from('contratos').select(COLUMNAS_CONTRATO).in('persona_id', ids),
    sb.from('saldos').select(COLUMNAS_SALDO).eq('ejercicio', anio).in('persona_id', ids),
    datosDelMes(ctx, anio, mes),
  ]);
  const pase = new Map(datos.filasTipo.filter((t) => t.minutos_pase > 0).map((t) => [t.id, t.minutos_pase]));
  const corte = corteDelAnio(anio, u.zona);
  const hoyU = hoy(u.zona);
  const salida: PersonaEquipo[] = [];
  for (const id of ids) {
    const p = personas.find((x) => x.id === id);
    if (!p || !p.activo) continue;
    const ks = ((todos ?? []) as Array<ContratoFicha & { persona_id: string }>).filter((k) => k.persona_id === id);
    const enEsta = ks.filter((k) => k.nodo_id === u.nodoId && k.estamento_id === u.estamentoId);
    const vigente = enEsta.find((k) => k.vigente_desde <= hoyU && (!k.vigente_hasta || k.vigente_hasta >= hoyU)) ?? enEsta[0] ?? null;
    const susSaldos = ((saldos ?? []) as FilaSaldo[]).filter((s) => s.persona_id === id);
    const delMes = susSaldos.find((s) => s.periodo === mes);
    salida.push({
      id,
      nombre: nombreCompleto(p),
      contrato: vigente,
      asignadas: asignadasDelMes(datos.logicos, id, anio, mes, pase).asignadas,
      realizadas: (delMes?.realizado ?? 0) + (delMes?.cambio_hora ?? 0),
      jornada: jornadaDelMes(ks, anio, mes),
      saldo: corte ? saldoAnio(susSaldos, ks, anio, corte) : null,
    });
  }
  salida.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return { personas: salida, corte: corte ? textoCorte(corte, u.zona) : null };
}

export interface MesFicha {
  mes: number;
  asignadas: number;
  borrador: number;
  realizadas: number;
  jornada: number;
  apuntes: number;
  /** Lo que cuenta en jornada menos la jornada del mes; null si el mes no ha terminado. */
  saldo: number | null;
  enCurso: boolean;
}

export interface ApunteFicha extends FilaMovimiento {
  autor: string | null;
}

export interface FichaHoras {
  persona: FilaPersona;
  contratos: ContratoFicha[];
  /** El contrato vigente en la unidad de quien mira: el que se edita desde la ficha. */
  contrato: ContratoFicha | null;
  meses: MesFicha[];
  saldo: number | null;
  corte: string | null;
  apuntes: ApunteFicha[];
}

/** La ficha de horas de una persona en un año. null si quien mira no la ve. */
export async function fichaHoras(sb: Base, ctx: ContextoConUnidad, personaId: string, anio: number): Promise<FichaHoras | null> {
  const u = ctx.unidad;
  const [personas, { data: contratos }, tipos, { data: turnos }, { data: saldos }, { data: apuntes }] = await Promise.all([
    leerPersonas(sb),
    sb.from('contratos').select(COLUMNAS_CONTRATO).eq('persona_id', personaId).order('vigente_desde'),
    leerTipos(sb, u),
    sb
      .from('turnos')
      .select('id,inicio,fin,estado,tipo_turno_id,turno_origen_id')
      .eq('persona_id', personaId)
      .eq('nodo_id', u.nodoId)
      .gte('inicio', `${anio - 1}-12-30T00:00:00Z`)
      .lt('inicio', `${anio + 1}-01-03T00:00:00Z`)
      .in('estado', ['borrador', 'publicado', 'realizado'])
      .limit(3000),
    sb.from('saldos').select(COLUMNAS_SALDO).eq('persona_id', personaId).eq('ejercicio', anio),
    sb
      .from('movimientos')
      .select(COLUMNAS_MOVIMIENTO)
      .eq('persona_id', personaId)
      .eq('ejercicio', anio)
      .in('tipo', ['ajuste', 'pago_extra', 'saldo_anterior'])
      .order('fecha', { ascending: false })
      .limit(500),
  ]);
  const persona = personas.find((p) => p.id === personaId);
  if (!persona) return null;
  const ks = (contratos ?? []) as ContratoFicha[];
  const filas = (turnos ?? []) as TurnoHoras[];
  const idsOrigen = [...new Set(filas.map((t) => t.turno_origen_id).filter((x): x is string => !!x))];
  const { data: origenes } = idsOrigen.length ? await sb.from('turnos').select('id,inicio,fin').in('id', idsOrigen) : { data: [] };
  const mapaOrigen = new Map((origenes ?? []).map((o) => [o.id as string, { inicio: o.inicio as string, fin: o.fin as string }]));
  const pase = new Map(tipos.filter((t) => t.minutos_pase > 0).map((t) => [t.id, t.minutos_pase]));
  const porMes = asignadasPorMes(filas, mapaOrigen, pase, (iso) => local(iso, u.zona).fecha);
  const ss = (saldos ?? []) as FilaSaldo[];
  const hoyU = hoy(u.zona);
  const meses: MesFicha[] = [];
  for (let m = 1; m <= 12; m++) {
    const clave = `${anio}-${String(m).padStart(2, '0')}`;
    const a = porMes.get(clave) ?? { asignadas: 0, borrador: 0 };
    const s = ss.find((x) => x.periodo === m);
    const jornada = jornadaDelMes(ks, anio, m);
    const terminado = ultimoDia(anio, m) < hoyU;
    meses.push({
      mes: m,
      asignadas: a.asignadas,
      borrador: a.borrador,
      realizadas: (s?.realizado ?? 0) + (s?.cambio_hora ?? 0),
      jornada,
      apuntes: (s?.ajuste ?? 0) + (s?.pago_extra ?? 0) + (s?.saldo_anterior ?? 0),
      saldo: terminado && (jornada > 0 || (s?.minutos_jornada ?? 0) !== 0) ? (s?.minutos_jornada ?? 0) - jornada : null,
      enCurso: !terminado && clave <= hoyU.slice(0, 7),
    });
  }
  const corte = corteDelAnio(anio, u.zona);
  const nombres = new Map(personas.map((p) => [p.id, nombreCompleto(p)]));
  return {
    persona,
    contratos: ks,
    contrato:
      ks.find((k) => k.nodo_id === u.nodoId && k.estamento_id === u.estamentoId && k.vigente_desde <= hoyU && (!k.vigente_hasta || k.vigente_hasta >= hoyU)) ??
      ks.find((k) => k.nodo_id === u.nodoId && k.estamento_id === u.estamentoId) ??
      null,
    meses,
    saldo: corte ? saldoAnio(ss, ks, anio, corte) : null,
    corte: corte ? textoCorte(corte, u.zona) : null,
    apuntes: ((apuntes ?? []) as FilaMovimiento[]).map((m) => ({ ...m, autor: m.autor_id ? (nombres.get(m.autor_id) ?? null) : null })),
  };
}
