// Lo que leen las páginas, en el servidor y con la sesión de quien mira: las reglas por fila de
// la base deciden qué sale (el equipo ve lo publicado de su unidad; quien gestiona, también los
// borradores).

import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { Base } from '@/lib/supabase/base';
import { DOCUMENTO_PRIVACIDAD } from './consentimiento';
import { COOKIE_PERFIL, valorPerfil } from './perfil';
import { clienteServidor } from './supabase/servidor';
import { claveMes, fechaConAnio, festivoEnAnio, hoy, local, primerDia, rejillaDelMes, sumarDias, ultimoDia, ZONA_POR_DEFECTO } from './fechas';
import {
  apuntesDe,
  asignadasDelMes,
  COLUMNAS_MOVIMIENTO,
  jornadaDelMes,
  jornadaEntre,
  realizadasDe,
  type ContratoJornada,
  type FilaMovimiento,
} from './horas';
import { calendarioMes, type EstadoMes, type MesCalendario, type TipoCalendario } from './planilla';
import {
  COLUMNAS_TIPO,
  COLUMNAS_TURNO,
  nombreCompleto,
  nombresCortos,
  porDia,
  tiposCalendario,
  turnosLogicos,
  type FilaPersona,
  type FilaTipo,
  type FilaTurno,
  type TurnoLogico,
} from './vista';

export interface Unidad {
  nodoId: string;
  nombre: string;
  centro: string | null;
  zona: string;
  estamentoId: string;
  estamento: string;
}

/** Un perfil con que se puede trabajar, mirando una unidad. Sale de mis_perfiles en la base. */
export interface Perfil {
  /** Lo que se guarda en la cookie: clave, nodo y estamento. */
  valor: string;
  /** Lo que la base entiende en la cabecera x-relevo-perfil. */
  clave: string;
  tipo: 'administracion' | 'trabajo' | 'cargo';
  /** «Administración», el cargo más alto en ese lugar o el escalón de quien hace los turnos. */
  escalon: string;
  entidadId: string;
  personaId: string;
  unidad: Unidad;
}

export interface Contexto {
  usuarioId: string;
  correo: string | null;
  /** Todos los perfiles de quien mira, para el selector. */
  perfiles: Perfil[];
  /** El elegido en este dispositivo, o el único que tiene. */
  perfil: Perfil | null;
  /** Tiene ficha en algún centro, aunque no tenga perfiles. */
  ficha: boolean;
  persona: { id: string; nombre: string; apellidos: string; entidadId: string } | null;
  unidad: Unidad | null;
  gestiona: boolean;
  /** Puede cambiar la configuración de la unidad: contratos, reglas, festivos, secuencias. */
  configura: boolean;
  valida: boolean;
  /** Trabaja como administración de Relevo. */
  administra: boolean;
  consentido: boolean;
}

const TIPOS_PERFIL = new Set(['administracion', 'trabajo', 'cargo']);

async function leerPerfiles(sb: Base): Promise<Perfil[]> {
  const { data } = await sb.rpc('mis_perfiles');
  return (data ?? [])
    .filter((f) => TIPOS_PERFIL.has(f.tipo))
    .map((f) => ({
      valor: valorPerfil({ clave: f.clave, nodoId: f.nodo_id, estamentoId: f.estamento_id }),
      clave: f.clave,
      tipo: f.tipo as Perfil['tipo'],
      escalon: f.escalon,
      entidadId: f.entidad_id,
      personaId: f.persona_id,
      unidad: {
        nodoId: f.nodo_id,
        nombre: f.unidad,
        centro: f.centro ?? null,
        zona: f.zona ?? ZONA_POR_DEFECTO,
        estamentoId: f.estamento_id,
        estamento: f.estamento,
      },
    }));
}

async function tieneFicha(sb: Base, usuarioId: string): Promise<boolean> {
  const { data } = await sb.from('personas').select('id').eq('usuario_id', usuarioId).eq('activo', true).limit(1);
  return (data ?? []).length > 0;
}

/**
 * Quién mira, con qué perfil y en qué unidad. La primera vez que entra, une su cuenta con sus
 * fichas por el correo. El perfil sale de la cookie de este dispositivo; si no hay cookie y tiene
 * uno solo, ese. Una cookie que ya no vale no se cambia por otro perfil: hay que volver a elegir.
 */
export const contexto = cache(async (): Promise<Contexto | null> => {
  const sb = await clienteServidor();
  const { data } = await sb.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const usuarioId = claims.sub;
  let perfiles = await leerPerfiles(sb);
  if (!perfiles.length) {
    await sb.rpc('vincular_cuenta');
    perfiles = await leerPerfiles(sb);
  }
  const pedido = (await cookies()).get(COOKIE_PERFIL)?.value;
  const perfil = perfiles.find((p) => p.valor === pedido) ?? (!pedido && perfiles.length === 1 ? perfiles[0] : null);
  const base: Contexto = {
    usuarioId,
    correo: (claims.email as string | undefined) ?? null,
    perfiles,
    perfil,
    ficha: perfiles.length > 0,
    persona: null,
    unidad: null,
    gestiona: false,
    configura: false,
    valida: false,
    administra: false,
    consentido: false,
  };
  if (!perfiles.length) base.ficha = await tieneFicha(sb, usuarioId);
  if (!perfil) return base;

  const [{ data: persona }, { data: consentimientos }] = await Promise.all([
    sb.from('personas').select('id,nombre,apellidos,entidad_id').eq('id', perfil.personaId).single(),
    sb.from('consentimientos').select('id').eq('persona_id', perfil.personaId).eq('documento', DOCUMENTO_PRIVACIDAD).is('retirado_en', null).limit(1),
  ]);
  if (!persona) return base;
  base.persona = { id: persona.id, nombre: persona.nombre, apellidos: persona.apellidos, entidadId: persona.entidad_id };
  base.unidad = perfil.unidad;
  base.consentido = (consentimientos ?? []).length > 0;
  base.administra = perfil.tipo === 'administracion';
  // Con la cabecera del perfil, la base contesta como si solo tuviera ese perfil.
  const u = perfil.unidad;
  const [g, v, c] = await Promise.all([
    sb.rpc('puede', { p_capacidad: 'gestionar', p_nodo: u.nodoId, p_estamento: u.estamentoId }),
    sb.rpc('puede', { p_capacidad: 'validar', p_nodo: u.nodoId, p_estamento: u.estamentoId }),
    sb.rpc('puede', { p_capacidad: 'configurar', p_nodo: u.nodoId, p_estamento: u.estamentoId }),
  ]);
  base.gestiona = g.data === true;
  base.valida = v.data === true;
  base.configura = c.data === true;
  return base;
});

/** Quien mira con su ficha y su unidad: lo que necesitan las páginas de la app. */
export interface ContextoConUnidad extends Contexto {
  perfil: Perfil;
  persona: NonNullable<Contexto['persona']>;
  unidad: Unidad;
}

/** El contexto con perfil, ficha y unidad, o null si le falta alguno. */
export function conUnidad(ctx: Contexto | null): ContextoConUnidad | null {
  return ctx?.perfil && ctx.persona && ctx.unidad ? { ...ctx, perfil: ctx.perfil, persona: ctx.persona, unidad: ctx.unidad } : null;
}

/**
 * Al principio de cada página de la app. El layout comprueba lo mismo, pero un layout no impide
 * que la página se ejecute: cada página se protege sola. Sin sesión va a /entrar; con varios
 * perfiles y ninguno elegido en este dispositivo, a /perfil; sin ficha o sin perfiles, a
 * /sin-unidad; sin haber aceptado la privacidad, a /bienvenida.
 */
export const exigirUnidad = cache(async (): Promise<ContextoConUnidad> => {
  const ctx = await contexto();
  if (!ctx) redirect('/entrar');
  if (!ctx.perfil) redirect(ctx.perfiles.length ? '/perfil' : '/sin-unidad');
  const listo = conUnidad(ctx);
  if (!listo) redirect('/sin-unidad');
  if (!listo.consentido) redirect('/bienvenida');
  return listo;
});

export function textoUnidad(u: Unidad | null): string {
  if (!u) return '';
  return u.centro ? `${u.nombre} · ${u.centro}` : u.nombre;
}

// ---------- el mes de la unidad ----------

export interface FilaCobertura {
  fecha: string;
  clase: 'laborable' | 'fin_de_semana' | 'festivo';
  festivo: string | null;
  festivo_sin_revisar: boolean;
  tipo_turno_id: string;
  requeridas: number | null;
  tope: number | null;
  cubiertas: number;
  por_cambiar: number;
  sin_cubrir: number;
  falta: number;
  de_mas: number;
  de_mas_sin_motivo: number;
  en_lugar_de: string | null;
  cubierto_por: string | null;
  reemplazos: number;
}

export interface DatosMes {
  anio: number;
  mes: number;
  desde: string;
  hasta: string;
  calendario: MesCalendario;
  tipos: TipoCalendario[];
  filasTipo: FilaTipo[];
  logicos: TurnoLogico[];
  personas: FilaPersona[];
  nombres: Map<string, string>;
  festivos: Map<string, string>;
  cobertura: FilaCobertura[];
  borradores: number;
  publicados: number;
  estado: EstadoMes;
  validacionId: string | null;
}

/** Los festivos que valen en la unidad entre dos años (los que se repiten cada año, también). */
export async function festivosDeLaUnidad(sb: Base, u: Unidad, anios: number[]): Promise<Map<string, string>> {
  const { data: nodos } = await sb.from('nodos').select('id,padre_id');
  const ancestros = new Set<string>();
  for (let n: string | null = u.nodoId; n; n = (nodos ?? []).find((x) => x.id === n)?.padre_id ?? null) ancestros.add(n);
  const { data } = await sb.from('festivos').select('nodo_id,fecha,nombre,estado,cada_anio,pascua');
  const m = new Map<string, string>();
  for (const f of data ?? []) {
    if (f.estado === 'descartado' || (f.nodo_id && !ancestros.has(f.nodo_id))) continue;
    for (const a of anios) {
      const dia = festivoEnAnio({ fecha: f.fecha, cadaAnio: f.cada_anio, pascua: f.pascua }, a);
      if (dia) m.set(dia, f.nombre);
    }
  }
  return m;
}

export async function leerTurnos(sb: Base, u: Unidad, desde: string, hasta: string, personaId?: string): Promise<FilaTurno[]> {
  let q = sb
    .from('turnos')
    .select(COLUMNAS_TURNO)
    .eq('nodo_id', u.nodoId)
    .eq('estamento_id', u.estamentoId)
    .gte('inicio', `${sumarDias(desde, -1)}T00:00:00Z`)
    .lt('inicio', `${sumarDias(hasta, 2)}T00:00:00Z`)
    .in('estado', ['borrador', 'publicado', 'realizado', 'fraccionado'])
    .order('inicio');
  if (personaId) q = q.eq('persona_id', personaId);
  const { data, error } = await q.limit(5000);
  if (error) throw new Error(error.message);
  return (data ?? []) as FilaTurno[];
}

export async function leerTipos(sb: Base, u: Unidad): Promise<FilaTipo[]> {
  const { data } = await sb.from('tipos_turno').select(`${COLUMNAS_TIPO},estamento_id`).eq('nodo_id', u.nodoId);
  return ((data ?? []) as Array<FilaTipo & { estamento_id: string | null }>).filter((t) => !t.estamento_id || t.estamento_id === u.estamentoId);
}

export async function leerPersonas(sb: Base): Promise<FilaPersona[]> {
  const { data } = await sb.from('personas').select('id,nombre,apellidos,activo').order('apellidos');
  return (data ?? []) as FilaPersona[];
}

export async function datosDelMes(ctx: ContextoConUnidad, anio: number, mes: number): Promise<DatosMes> {
  const u = ctx.unidad;
  const sb = await clienteServidor();
  const { desde, hasta } = rejillaDelMes(anio, mes);
  const [filas, filasTipo, personas, cob, val] = await Promise.all([
    leerTurnos(sb, u, desde, hasta),
    leerTipos(sb, u),
    leerPersonas(sb),
    sb.rpc('cobertura', { p_nodo: u.nodoId, p_estamento: u.estamentoId, p_desde: desde, p_hasta: hasta }),
    sb.from('validaciones').select('id,validado_por,created_at').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId).eq('ejercicio', anio).eq('periodo', mes).limit(1),
  ]);
  const logicos = turnosLogicos(filas, u.zona);
  const nombres = nombresCortos(personas);
  const tipos = tiposCalendario(filasTipo);
  const cobertura = ((cob.data ?? []) as FilaCobertura[]).map((c) => ({ ...c, fecha: String(c.fecha).slice(0, 10) }));
  const festivos = new Map<string, string>();
  for (const c of cobertura) if (c.festivo) festivos.set(c.fecha, c.festivo);
  const delMes = logicos.filter((t) => t.fecha >= primerDia(anio, mes) && t.fecha <= ultimoDia(anio, mes));
  const borradores = delMes.filter((t) => t.estado === 'borrador').length;
  const publicados = delMes.length - borradores;
  const validacion = val.data?.[0] as { id: string; validado_por: string; created_at: string } | undefined;
  let estado: EstadoMes;
  if (validacion) {
    const quien = personas.find((p) => p.id === validacion.validado_por);
    estado = { tipo: 'validado', por: quien ? nombreCompleto(quien) : 'el jefe', el: fechaConAnio(local(validacion.created_at, u.zona).fecha) };
  } else estado = publicados > 0 ? { tipo: 'tentativo' } : { tipo: 'borrador' };
  const calendario = calendarioMes(anio, mes, porDia(logicos, (id) => (id ? (nombres.get(id) ?? 'Alguien') : null)), tipos, festivos, estado);
  return {
    anio,
    mes,
    desde,
    hasta,
    calendario,
    tipos,
    filasTipo,
    logicos,
    personas,
    nombres,
    festivos,
    cobertura,
    borradores,
    publicados,
    estado,
    validacionId: validacion?.id ?? null,
  };
}

/** El mes que se enseña si no se pide otro: el de hoy en la unidad. */
export function mesActual(zona: string): { anio: number; mes: number; clave: string } {
  const [a, m] = hoy(zona).split('-').map(Number);
  return { anio: a, mes: m, clave: claveMes(a, m) };
}

// ---------- horas del mes ----------

export interface HorasMes {
  /** Publicadas o hechas en el mes, con el pase de quien cierra la guardia. */
  asignadas: number;
  /** Lo que el libro de horas da por hecho en el mes. */
  realizadas: number;
  /** En borrador, sin publicar (solo lo ve quien gestiona). */
  borrador: number;
  /** Jornada del contrato en el mes. */
  jornada: number;
  /** Ajustes, saldo de otro año y horas pagadas como extra, del mes. */
  apuntes: number;
  /** Saldo del año hasta el corte (hoy, o el último día si el mes ya pasó); null si el mes no ha empezado. */
  acumulado: number | null;
  corte: string | null;
  porTipo: Array<{ tipo: string; minutos: number }>;
  movimientos: FilaMovimiento[];
  contratos: ContratoJornada[];
}

/** Las horas de una persona en un mes. logicos: los turnos de la unidad tal como los ve quien mira. */
export async function horasDe(
  sb: Base,
  personaId: string,
  anio: number,
  mes: number,
  logicos: TurnoLogico[],
  tipos: FilaTipo[],
  zona: string,
): Promise<HorasMes> {
  const [{ data: movs }, { data: contratos }] = await Promise.all([
    sb.from('movimientos').select(COLUMNAS_MOVIMIENTO).eq('persona_id', personaId).eq('ejercicio', anio).lte('periodo', mes).order('fecha').limit(5000),
    sb.from('contratos').select('jornada_minutos,jornada_periodo,vigente_desde,vigente_hasta').eq('persona_id', personaId),
  ]);
  const todos = (movs ?? []) as FilaMovimiento[];
  const delMes = todos.filter((m) => m.periodo === mes);
  const ks = (contratos ?? []) as ContratoJornada[];
  const pase = new Map(tipos.filter((t) => t.minutos_pase > 0).map((t) => [t.id, t.minutos_pase]));
  const a = asignadasDelMes(logicos, personaId, anio, mes, pase);
  const hoyU = hoy(zona);
  const corteFecha = [ultimoDia(anio, mes), hoyU].sort()[0];
  const empezado = primerDia(anio, mes) <= hoyU;
  const acumulado = empezado
    ? todos.filter((m) => m.en_jornada && m.fecha <= corteFecha).reduce((s, m) => s + m.minutos, 0) - jornadaEntre(ks, `${anio}-01-01`, corteFecha)
    : null;
  return {
    asignadas: a.asignadas,
    realizadas: realizadasDe(delMes),
    borrador: a.borrador,
    jornada: jornadaDelMes(ks, anio, mes),
    apuntes: apuntesDe(delMes),
    acumulado,
    corte: empezado ? (corteFecha === hoyU ? 'hoy' : `el ${fechaConAnio(corteFecha).replace(/ de \d{4}$/, '')}`) : null,
    porTipo: [...a.porTipo.entries()].map(([tipo, minutos]) => ({ tipo, minutos })),
    movimientos: delMes.filter((m) => m.tipo !== 'realizado'),
    contratos: ks,
  };
}
