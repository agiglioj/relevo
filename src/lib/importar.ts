// Importar la planilla de la unidad (S12), del lado del servidor: leer el archivo con el formato de
// la unidad, poner a cada nombre su persona, comparar día por día con lo que ya hay en Relevo y
// devolverlo listo para revisar. No crea nada: lo aplica importar_turnos cuando el jefe confirma.

import type { SupabaseClient } from '@supabase/supabase-js';
import { diaSemana, fechaCorta, fechaLarga, festivoEnAnio } from './fechas';
import {
  compararConRelevo,
  marcasEncontradas,
  MESES,
  NOMBRE_FAMILIA,
  normalizar,
  type AvisoLectura,
  type ClaseDia,
  type CoberturaPlanilla,
  type DiaLeido,
  type FamiliaColor,
  type FormatoPlanilla,
  type FranjaPlanilla,
  type LecturaPlanilla,
  type TramoRelevo,
  type TurnoLeido,
} from './planilla';
import { leerPlanilla } from './planillaExcel';
import type { Unidad } from './datos';
import { leerPersonas, leerTipos, leerTurnos } from './datos';
import { nombreCompleto, turnosLogicos, type FilaPersona, type FilaTipo } from './vista';
import type { ColorTurno } from './turnos';

export interface TramoApi {
  /** Como lo escribe la planilla; null si nadie cubre el tramo. */
  texto: string | null;
  persona: string | null;
  inicio: string;
  fin: string;
  diaSiguiente: boolean;
}
export interface TurnoApi {
  tipo: string;
  sigla: string;
  color: ColorTurno;
  nombre: string;
  tramos: TramoApi[];
}
export interface DiaApi {
  fecha: string;
  corto: string;
  largo: string;
  clase: ClaseDia;
  festivo?: string;
  estado: 'nuevo' | 'igual' | 'cambia' | 'solo_relevo';
  turnos: TurnoApi[];
  otraHoja?: { bloque: string; turnos: TurnoApi[] };
  bloque?: string;
  entran: string[];
  salen: string[];
  protegido: string | null;
  publicado: boolean;
  afectados: string[];
  avisos: Array<{ tipo: 'deducido' | 'festivo' | 'cobertura' | 'sin_marca' | 'hueco' | 'paginas'; texto: string }>;
}
export interface NombreApi {
  texto: string;
  turnos: number;
  persona: string;
  encontrado: 'apellido' | 'varias' | 'nadie' | 'recordado';
}
export interface MarcaApi {
  clave: string;
  muestra: string;
  mayusculas: boolean;
  color: FamiliaColor;
  descripcion: string;
  cuenta: number;
  valor: string;
}
export interface RespuestaImportar {
  archivo: string;
  hojas: Array<{ nombre: string; leida: boolean; motivo?: string }>;
  desde: string | null;
  hasta: string | null;
  formato: FormatoPlanilla;
  formatoGuardado: boolean;
  franjas: FranjaPlanilla[];
  marcas: MarcaApi[];
  combinadas: string[];
  tipos: Array<{ id: string; sigla: string; nombre: string; color: ColorTurno }>;
  nombres: NombreApi[];
  personas: Array<{ id: string; nombre: string }>;
  dias: DiaApi[];
  avisosGenerales: string[];
}

export interface Opciones {
  formato?: FormatoPlanilla;
  /** Lo elegido en «Cómo se lee»: qué tipo de turno lleva cada marca y la regla de los huecos. */
  marcas?: { valores: Record<string, string>; huecos: boolean };
  /** Nombre de la planilla -> id de persona, o 'fuera'. */
  nombres?: Record<string, string>;
  /** Días en los que vale la otra hoja (el mismo día en otro bloque de mes). */
  otraHoja?: string[];
}

const ORIGEN_PROTEGIDO: Record<string, string> = {
  permuta: 'permuta aprobada',
  traspaso: 'cesión aprobada',
  fraccionamiento: 'reparto por tramos aprobado',
};

/** Las franjas que cubre un tipo de turno según su horario (para el formato de la primera vez). */
function franjasDelTipo(t: FilaTipo, franjas: FranjaPlanilla[]): string[] {
  const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const ini = aMin(t.inicio_local);
  const fin = ini + t.minutos;
  return franjas
    .filter((f) => {
      let a = aMin(f.inicio);
      if (a < ini) a += 1440;
      return a >= ini && a < fin;
    })
    .map((f) => f.etiqueta);
}

/** Aplica lo elegido en «Cómo se lee» al formato: qué tipo de turno lleva cada marca. */
export function formatoConMarcas(base: FormatoPlanilla, tipos: FilaTipo[], valores: Record<string, string>, huecos: boolean): FormatoPlanilla {
  const marcaDe = (clave: string) => (clave === 'mayusculas' ? ({ mayusculas: true } as const) : ({ color: clave.slice('color:'.length) as FamiliaColor } as const));
  const lista: FormatoPlanilla['tipos'] = [];
  for (const [clave, valor] of Object.entries(valores)) {
    const t = tipos.find((x) => x.id === valor);
    if (!t) continue;
    lista.push({ tipo: t.id, sigla: t.sigla, nombre: t.nombre, franjas: franjasDelTipo(t, base.franjas), marca: marcaDe(clave) });
  }
  lista.sort((a, b) => ('mayusculas' in a.marca ? -1 : 0) - ('mayusculas' in b.marca ? -1 : 0));
  return { ...base, tipos: lista, huecos: huecos ? 'primero' : 'preguntar' };
}

/** Los festivos que valen en la unidad entre dos años (los que se repiten cada año, también). */
async function festivosDeLaUnidad(sb: SupabaseClient, u: Unidad, anios: number[]): Promise<Map<string, string>> {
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

async function coberturaDeLaUnidad(sb: SupabaseClient, u: Unidad): Promise<CoberturaPlanilla | undefined> {
  const { data } = await sb
    .from('coberturas')
    .select('tipo_turno_id,clase,requeridas,reemplaza_tipo_id,vigente_desde,vigente_hasta')
    .eq('nodo_id', u.nodoId)
    .eq('estamento_id', u.estamentoId)
    .is('vigente_hasta', null);
  if (!data?.length) return undefined;
  const por = (clase: ClaseDia) => {
    const filas = data.filter((c) => c.clase === clase || c.clase === null);
    const requeridas = Object.fromEntries(filas.map((c) => [c.tipo_turno_id, c.requeridas]));
    const r = filas.find((c) => c.reemplaza_tipo_id);
    return { requeridas, reemplazo: r ? { tipo: r.tipo_turno_id as string, enLugarDe: r.reemplaza_tipo_id as string } : undefined };
  };
  const finde = por('fin_de_semana');
  const festivo = data.some((c) => c.clase === 'festivo') ? por('festivo') : finde;
  return { laborable: por('laborable'), fin_de_semana: finde, festivo };
}

function primerApellido(p: FilaPersona): string {
  return p.apellidos.trim().split(/\s+/)[0] ?? '';
}

/** Cada nombre de la planilla con su persona: lo elegido, lo recordado o el apellido. */
function nombresDe(lectura: LecturaPlanilla, unidad: FilaPersona[], recordados: Map<string, string>, elegidos: Record<string, string>): NombreApi[] {
  return lectura.personas.map(({ texto, tramos }) => {
    const n = normalizar(texto);
    if (elegidos[texto] !== undefined) return { texto, turnos: tramos, persona: elegidos[texto], encontrado: recordados.has(n) ? 'recordado' : 'apellido' };
    const recordado = recordados.get(n);
    if (recordado) return { texto, turnos: tramos, persona: recordado, encontrado: 'recordado' };
    const candidatos = unidad.filter(
      (p) => normalizar(primerApellido(p)) === n || normalizar(p.apellidos) === n || normalizar(`${p.nombre} ${primerApellido(p)}`) === n || normalizar(nombreCompleto(p)) === n,
    );
    if (candidatos.length === 1) return { texto, turnos: tramos, persona: candidatos[0].id, encontrado: 'apellido' };
    return { texto, turnos: tramos, persona: '', encontrado: candidatos.length > 1 ? 'varias' : 'nadie' };
  });
}

const TIPO_AVISO: Partial<Record<AvisoLectura['tipo'], DiaApi['avisos'][number]['tipo']>> = {
  deducido: 'deducido',
  festivo: 'festivo',
  cobertura: 'cobertura',
  sin_marca: 'sin_marca',
  hueco: 'hueco',
  paginas: 'paginas',
};

export async function prepararImportacion(sb: SupabaseClient, u: Unidad, nombreArchivo: string, datos: Uint8Array, opciones: Opciones): Promise<RespuestaImportar> {
  const [filasTipo, personas, { data: formatos }, { data: contratos }] = await Promise.all([
    leerTipos(sb, u),
    leerPersonas(sb),
    sb.from('formatos_planilla').select('id,definicion').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId).limit(1),
    sb.from('contratos').select('persona_id,vigente_hasta').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId),
  ]);
  const guardado = formatos?.[0] as { id: string; definicion: FormatoPlanilla } | undefined;
  const base = opciones.formato ?? guardado?.definicion;
  if (!base) throw new Error('La unidad aún no tiene el formato de su planilla. Pide que lo configuren antes de importar.');
  const formato = opciones.marcas ? formatoConMarcas(base, filasTipo, opciones.marcas.valores, opciones.marcas.huecos) : base;
  const { data: recordadosFilas } = guardado ? await sb.from('nombres_planilla').select('texto,persona_id').eq('formato_id', guardado.id) : { data: [] };
  const recordados = new Map((recordadosFilas ?? []).map((r) => [normalizar(r.texto), r.persona_id as string]));
  const idsUnidad = new Set((contratos ?? []).map((c) => c.persona_id as string));
  const unidad = personas.filter((p) => p.activo && idsUnidad.has(p.id));

  const anioHoy = new Date().getUTCFullYear();
  const festivos = await festivosDeLaUnidad(sb, u, [anioHoy - 1, anioHoy, anioHoy + 1, anioHoy + 2]);
  const cobertura = await coberturaDeLaUnidad(sb, u);
  const r = await leerPlanilla(datos, formato, { festivos: new Set(festivos.keys()), cobertura });
  const lectura = r.lectura;
  const otra = new Set(opciones.otraHoja ?? []);
  const diasElegidos: DiaLeido[] = lectura.dias.map((d) => (otra.has(d.fecha) && d.otraHoja ? { ...d, turnos: d.otraHoja.turnos } : d));

  const nombres = nombresDe(lectura, unidad, recordados, opciones.nombres ?? {});
  const personaDe = new Map(nombres.map((n) => [n.texto, n.persona && n.persona !== 'fuera' ? n.persona : null]));
  const personaDeTexto = (texto: string) => personaDe.get(texto) ?? null;

  // Lo que ya hay en Relevo en esas fechas, por día y tramo.
  const relevo = new Map<string, TramoRelevo[]>();
  const vivos = new Map<string, { estado: string; personas: string[] }>();
  if (lectura.desde && lectura.hasta) {
    const filas = await leerTurnos(sb, u, lectura.desde, lectura.hasta);
    for (const t of turnosLogicos(filas, u.zona)) {
      if (t.fecha < lectura.desde || t.fecha > lectura.hasta) continue;
      const lista = relevo.get(t.fecha) ?? [];
      for (const tr of t.tramos) {
        lista.push({
          tipo: t.tipo,
          persona: tr.personaId,
          inicio: tr.inicio,
          fin: tr.fin,
          diaSiguiente: tr.diaSiguiente,
          estado: tr.estado === 'borrador' ? 'borrador' : tr.estado === 'realizado' ? 'realizado' : 'publicado',
          cambiadoEnRelevo: ORIGEN_PROTEGIDO[tr.origen],
        });
        const v = vivos.get(t.fecha) ?? { estado: 'borrador', personas: [] };
        if (tr.estado !== 'borrador') v.estado = 'publicado';
        if (tr.personaId) v.personas.push(tr.personaId);
        vivos.set(t.fecha, v);
      }
      relevo.set(t.fecha, lista);
    }
  }
  const comparados = compararConRelevo({ ...lectura, dias: diasElegidos }, relevo, personaDeTexto);

  const tipoPorId = new Map(filasTipo.map((t) => [t.id, t]));
  const nombrePersona = new Map(personas.map((p) => [p.id, `${p.nombre} ${primerApellido(p)}`]));
  const corto = new Map(personas.map((p) => [p.id, primerApellido(p)]));
  const aTurno = (t: TurnoLeido): TurnoApi => {
    const tipo = tipoPorId.get(t.tipo);
    return {
      tipo: t.tipo,
      sigla: tipo?.sigla ?? t.tipo,
      color: tipo?.color ?? 'gris',
      nombre: tipo?.nombre ?? t.tipo,
      tramos: t.tramos.map((tr) => ({ texto: tr.persona, persona: tr.persona ? personaDeTexto(tr.persona) : null, inicio: tr.inicio, fin: tr.fin, diaSiguiente: tr.diaSiguiente })),
    };
  };
  const firmaATexto = (f: string) => {
    const [tipo, persona, inicio, fin] = f.split('|');
    const quien = persona.startsWith('?') ? `${persona.slice(1)} (sin persona en Relevo)` : persona ? (corto.get(persona) ?? 'alguien') : 'sin cubrir';
    return `${tipoPorId.get(tipo)?.sigla ?? 'turno'} ${quien} ${inicio}–${fin}`;
  };

  const dias: DiaApi[] = comparados.map((c) => {
    const d = lectura.dias.find((x) => x.fecha === c.fecha);
    const elegido = diasElegidos.find((x) => x.fecha === c.fecha);
    const v = vivos.get(c.fecha);
    const tocados = new Set<string>();
    if (c.publicado) for (const f of [...c.entran, ...c.salen]) {
      const p = f.split('|')[1];
      if (p && !p.startsWith('?')) tocados.add(p);
    }
    return {
      fecha: c.fecha,
      corto: fechaCorta(c.fecha),
      largo: fechaLarga(c.fecha),
      clase: d?.clase ?? (festivos.has(c.fecha) ? 'festivo' : diaSemana(c.fecha) >= 6 ? 'fin_de_semana' : 'laborable'),
      festivo: festivos.get(c.fecha),
      estado: c.estado,
      turnos: (elegido?.turnos ?? []).map(aTurno),
      // un mes trae los primeros días del siguiente: la otra versión es la del bloque del mes anterior
      otraHoja: d?.otraHoja ? { bloque: MESES[(Number(c.fecha.slice(5, 7)) + 10) % 12], turnos: d.otraHoja.turnos.map(aTurno) } : undefined,
      bloque: d?.otraHoja ? MESES[Number(c.fecha.slice(5, 7)) - 1] : undefined,
      entran: c.entran.map(firmaATexto),
      salen: c.salen.map(firmaATexto),
      protegido: c.protegido,
      publicado: c.publicado || v?.estado === 'publicado',
      afectados: [...tocados].map((id) => nombrePersona.get(id) ?? 'alguien'),
      avisos: (d?.avisos ?? []).flatMap((a) => (TIPO_AVISO[a.tipo] ? [{ tipo: TIPO_AVISO[a.tipo]!, texto: a.texto }] : [])),
    };
  });

  // Las marcas que hay en la planilla y qué tipo de turno lleva cada una según el formato.
  const cuentas = marcasEncontradas(r.crudos);
  const muestra = (cond: (l: { mayusculas: boolean; color: FamiliaColor }) => boolean) => {
    for (const c of r.crudos) for (const ls of Object.values(c.franjas)) for (const l of ls) if (cond(l)) return l.texto;
    return '';
  };
  const tipoDeMarca = (clave: string) =>
    formato.tipos.find((t) => (clave === 'mayusculas' ? 'mayusculas' in t.marca : 'color' in t.marca && `color:${t.marca.color}` === clave))?.tipo ?? 'deducir';
  const marcas: MarcaApi[] = [];
  if (cuentas.mayusculas)
    marcas.push({ clave: 'mayusculas', muestra: muestra((l) => l.mayusculas), mayusculas: true, color: 'negro', descripcion: 'En mayúsculas', cuenta: cuentas.mayusculas, valor: tipoDeMarca('mayusculas') });
  for (const [fam, n] of Object.entries(cuentas.colores) as Array<[FamiliaColor, number]>) {
    marcas.push({ clave: `color:${fam}`, muestra: muestra((l) => !l.mayusculas && l.color === fam), mayusculas: false, color: fam, descripcion: `En ${NOMBRE_FAMILIA[fam]}`, cuenta: n, valor: tipoDeMarca(`color:${fam}`) });
  }

  const avisosGenerales = lectura.avisos.filter((a) => !a.fecha).map((a) => a.texto);
  for (const h of r.hojas) if (!h.leida && h.motivo) avisosGenerales.push(`La hoja «${h.nombre}» no se lee: ${h.motivo}`);
  return {
    archivo: nombreArchivo,
    hojas: r.hojas,
    desde: lectura.desde,
    hasta: lectura.hasta,
    formato,
    formatoGuardado: !!guardado,
    franjas: formato.franjas,
    marcas,
    combinadas: r.combinadas,
    tipos: [...filasTipo].sort((a, b) => b.minutos - a.minutos).map((t) => ({ id: t.id, sigla: t.sigla, nombre: t.nombre, color: t.color })),
    nombres,
    personas: unidad.map((p) => ({ id: p.id, nombre: nombreCompleto(p) })),
    dias,
    avisosGenerales,
  };
}
