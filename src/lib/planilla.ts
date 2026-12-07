// La planilla de turnos de una unidad: leerla (de lo que pone cada celda a turnos), compararla
// con lo que ya hay en Relevo y armar el calendario del mes que se imprime o se descarga, con el
// diseño de Relevo. Sin dependencias: lo usan la ruta que lee el archivo, la que genera el Excel
// y las piezas de la pantalla.
//
// El formato de cada unidad se aprende al importar la primera vez y se guarda en la base
// (formatos_planilla). En Miramar: mañana, tarde y noche en filas; la guardia de 24 h en
// MAYÚSCULAS, el turno de 12 h en rojo y el de 6 h en negro; la tarde y la noche van en una
// celda combinada cuando llevan lo mismo; a cada persona se la nombra por su apellido.

import type { ColorTurno } from './turnos.ts';

export type FamiliaColor = 'negro' | 'gris' | 'rojo' | 'naranja' | 'amarillo' | 'verde' | 'azul' | 'violeta' | 'rosa';
export type ClaseDia = 'laborable' | 'fin_de_semana' | 'festivo';

export const NOMBRE_FAMILIA: Record<FamiliaColor, string> = {
  negro: 'negro',
  gris: 'gris',
  rojo: 'rojo',
  naranja: 'naranja',
  amarillo: 'amarillo',
  verde: 'verde',
  azul: 'azul',
  violeta: 'violeta',
  rosa: 'rosa',
};

/** Una fila del día en la planilla (mañana, tarde, noche) y su horario local. */
export interface FranjaPlanilla {
  /** Lo que pone la primera columna: «M», «T», «N». */
  etiqueta: string;
  nombre: string;
  /** HH:MM. Si el fin es igual o anterior al inicio, acaba al día siguiente. */
  inicio: string;
  fin: string;
}

/** Cómo se reconoce en la planilla a un tipo de turno. */
export type MarcaPlanilla = { mayusculas: true } | { color: FamiliaColor };

export interface TipoPlanilla {
  /** Id del tipo de turno en Relevo (en los ejemplos, una clave). */
  tipo: string;
  sigla: string;
  nombre: string;
  /** Las franjas que cubre, en orden. */
  franjas: string[];
  marca: MarcaPlanilla;
}

export interface FormatoPlanilla {
  version: 1;
  franjas: FranjaPlanilla[];
  /** En orden: manda la primera marca que se cumple (en Miramar, las mayúsculas antes que el color). */
  tipos: TipoPlanilla[];
  /** Franjas que van en la misma celda que la anterior cuando llevan a las mismas personas. */
  combinar: string[];
  /** Un nombre con una marca que no es de ningún tipo (otro color) ocupa el turno o el tramo que falta en su franja. */
  otrasMarcas: 'deducir' | 'preguntar';
  /** Si a un turno le falta una franja y en ella sobra alguien de un turno corto, la cubre el primero que sobra. */
  huecos: 'primero' | 'preguntar';
}

/** Una línea de una celda: un nombre con su marca. */
export interface LineaPlanilla {
  texto: string;
  mayusculas: boolean;
  color: FamiliaColor;
}

/** Un día tal como está en la hoja, antes de deducir turnos. */
export interface DiaCrudo {
  fecha: string;
  hoja: string;
  /** Celda del número del día, para poder ir a mirarla. */
  celda: string;
  /** AAAA-MM del bloque de mes en el que aparece (un mes puede traer los primeros días del siguiente). */
  mesDeLaHoja: string;
  /** El número del día lleva el mismo relleno que los fines de semana. */
  sombreado: boolean;
  franjas: Record<string, LineaPlanilla[]>;
}

export interface CoberturaClase {
  /** Personas previstas por tipo de turno (clave: TipoPlanilla.tipo). */
  requeridas: Record<string, number>;
  /** Las personas de más de un tipo ocupan el lugar de otro (la guardia doble en Miramar). */
  reemplazo?: { tipo: string; enLugarDe: string };
}
export type CoberturaPlanilla = Record<ClaseDia, CoberturaClase>;

export interface TramoLeido {
  /** Como lo escribe la planilla; null si nadie cubre ese tramo. */
  persona: string | null;
  franjas: string[];
  inicio: string;
  fin: string;
  diaSiguiente: boolean;
}

export interface TurnoLeido {
  /** En Relevo, el turno entero (el original si va por tramos); en una planilla leída, no hay. */
  id?: string;
  tipo: string;
  /** Uno si el turno no va partido. */
  tramos: TramoLeido[];
  /** Por qué se dedujo, si no salía directo de las marcas. */
  deducido?: string;
}

export type TipoAviso = 'deducido' | 'sin_marca' | 'hueco' | 'paginas' | 'festivo' | 'fecha' | 'texto' | 'cobertura' | 'hoja';

export interface AvisoLectura {
  tipo: TipoAviso;
  texto: string;
  fecha?: string;
}

export interface SinAsignar {
  persona: string;
  franja: string;
  color: FamiliaColor;
}

export interface DiaLeido {
  fecha: string;
  clase: ClaseDia;
  sombreado: boolean;
  /** Hoja y celda del número del día. */
  origen: string;
  turnos: TurnoLeido[];
  avisos: AvisoLectura[];
  sinAsignar: SinAsignar[];
  /** Si otra hoja trae el mismo día y no coincide: lo que pone esa otra. */
  otraHoja?: { origen: string; turnos: TurnoLeido[] };
}

export interface LecturaPlanilla {
  dias: DiaLeido[];
  /** Cada nombre distinto de la planilla y cuántos tramos lleva. */
  personas: { texto: string; tramos: number }[];
  avisos: AvisoLectura[];
  desde: string | null;
  hasta: string | null;
}

// ---------- ayudas ----------

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Sin tildes, en minúsculas y con los espacios justos: para comparar nombres. */
export function normalizar(t: string): string {
  return t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** «BAUZÀ» sí; «Bauzà», no, ni «B.», que tiene una sola letra. */
export function esMayusculas(t: string): boolean {
  const letras = t.replace(/[^\p{L}]/gu, '');
  return letras.length >= 2 && letras === letras.toLocaleUpperCase('es-ES') && letras !== letras.toLocaleLowerCase('es-ES');
}

/** Familia de un color ARGB o RGB («FFB0392E» es rojo). Sin color, negro. */
export function familiaDeColor(argb?: string | null): FamiliaColor {
  if (!argb) return 'negro';
  const hex = argb.replace(/^#/, '').slice(-6);
  if (!/^[0-9a-f]{6}$/i.test(hex)) return 'negro';
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : l > 0.5 ? d / (2 - max - min) : d / (max + min);
  if (s < 0.25 || l < 0.1) return l < 0.6 ? 'negro' : 'gris';
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 345) return 'rojo';
  if (h < 45) return 'naranja';
  if (h < 70) return 'amarillo';
  if (h < 170) return 'verde';
  if (h < 260) return 'azul';
  if (h < 300) return 'violeta';
  return 'rosa';
}

export function fechaDe(anio: number, mes0: number, dia: number): string {
  return new Date(Date.UTC(anio, mes0, dia)).toISOString().slice(0, 10);
}

export function sumarDias(fecha: string, n: number): string {
  const [a, m, d] = fecha.split('-').map(Number);
  return fechaDe(a, m - 1, d + n);
}

/** 1 lunes … 7 domingo. */
export function diaSemanaIso(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  const w = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

/** «jueves 24/12/2026». */
export function fechaCorta(fecha: string): string {
  const [a, m, d] = fecha.split('-');
  const [aa, mm, dd] = fecha.split('-').map(Number);
  const w = new Date(Date.UTC(aa, mm - 1, dd)).getUTCDay();
  return `${DIAS_SEMANA[w]} ${d}/${m}/${a}`;
}

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function franja(formato: FormatoPlanilla, etiqueta: string): FranjaPlanilla {
  const f = formato.franjas.find((x) => x.etiqueta === etiqueta);
  if (!f) throw new Error(`La franja ${etiqueta} no está en el formato.`);
  return f;
}

/** «turno de día 12 h»: para las frases de los avisos. */
function turno(t: TipoPlanilla): string {
  return `turno de ${t.nombre.toLocaleLowerCase('es-ES')}`;
}

function enLaFranja(f: FranjaPlanilla): string {
  return `la ${f.nombre}`;
}

export function claseDelDia(fecha: string, festivos: Set<string>, sombreado = false): ClaseDia {
  const w = diaSemanaIso(fecha);
  if (festivos.has(fecha) || (w <= 5 && sombreado)) return 'festivo';
  return w >= 6 ? 'fin_de_semana' : 'laborable';
}

// ---------- de las celdas a los turnos ----------

interface Instancia {
  tipo: TipoPlanilla;
  slots: Record<string, string | null>;
  deducido: string[];
}

function tipoDeLinea(linea: LineaPlanilla, etiqueta: string, formato: FormatoPlanilla): TipoPlanilla | null {
  for (const t of formato.tipos) {
    const cumple = 'mayusculas' in t.marca ? linea.mayusculas : linea.color === t.marca.color;
    if (cumple) return t.franjas.includes(etiqueta) ? t : null;
  }
  return null;
}

/** Previstas de cada tipo ese día, con el reemplazo aplicado (la guardia doble quita el turno que reemplaza). */
function previstas(formato: FormatoPlanilla, cobertura: CoberturaClase | undefined, cuenta: (t: string) => number): Record<string, number> | null {
  if (!cobertura) return null;
  const req: Record<string, number> = {};
  for (const t of formato.tipos) req[t.tipo] = cobertura.requeridas[t.tipo] ?? 0;
  const r = cobertura.reemplazo;
  if (r && req[r.tipo] !== undefined && req[r.enLugarDe] !== undefined) {
    const extra = Math.max(cuenta(r.tipo) - req[r.tipo], 0);
    const sust = Math.min(extra, req[r.enLugarDe]);
    req[r.tipo] += sust;
    req[r.enLugarDe] -= sust;
  }
  return req;
}

function tramosDe(inst: Instancia, formato: FormatoPlanilla): TramoLeido[] {
  const tramos: TramoLeido[] = [];
  for (const et of inst.tipo.franjas) {
    const p = inst.slots[et] ?? null;
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && ultimo.persona === p) {
      ultimo.franjas.push(et);
    } else {
      tramos.push({ persona: p, franjas: [et], inicio: '', fin: '', diaSiguiente: false });
    }
  }
  for (const t of tramos) {
    const a = franja(formato, t.franjas[0]);
    const z = franja(formato, t.franjas[t.franjas.length - 1]);
    t.inicio = a.inicio;
    t.fin = z.fin;
    // Cruza la medianoche si alguna de sus franjas lo hace o si acaba a una hora igual o anterior.
    t.diaSiguiente = t.franjas.some((e) => aMinutos(franja(formato, e).fin) <= aMinutos(franja(formato, e).inicio)) || aMinutos(z.fin) <= aMinutos(a.inicio);
  }
  return tramos;
}

/**
 * Deduce los turnos de un día. Cada nombre toma el tipo de su marca; un mismo tipo en varias
 * franjas con la misma persona es un turno, y con personas distintas, un turno por tramos.
 * Con la cobertura del día se resuelve lo que las marcas no dicen: un nombre sin marca conocida
 * ocupa el turno o el tramo que falta, y si a un turno le falta una franja y en ella sobra
 * alguien de un turno corto, la cubre el primero que sobra (la mañana de la guardia partida).
 */
export function deducirDia(dia: DiaCrudo, formato: FormatoPlanilla, clase: ClaseDia, cobertura?: CoberturaClase): Omit<DiaLeido, 'otraHoja'> {
  const avisos: AvisoLectura[] = [];
  const ocup = new Map<string, Map<string, string[]>>();
  const orden = new Map<string, string[]>();
  let otros: Array<SinAsignar & { pos: number }> = [];

  for (const f of formato.franjas) {
    const lineas = dia.franjas[f.etiqueta] ?? [];
    orden.set(
      f.etiqueta,
      lineas.map((l) => l.texto),
    );
    lineas.forEach((l, pos) => {
      const t = tipoDeLinea(l, f.etiqueta, formato);
      if (!t) {
        otros.push({ persona: l.texto, franja: f.etiqueta, color: l.color, pos });
        return;
      }
      const porFranja = ocup.get(t.tipo) ?? new Map<string, string[]>();
      const lista = porFranja.get(f.etiqueta) ?? [];
      if (!lista.includes(l.texto)) lista.push(l.texto);
      porFranja.set(f.etiqueta, lista);
      ocup.set(t.tipo, porFranja);
    });
  }

  // Turnos por tipo: quien está en todas sus franjas tiene uno entero; el resto, por tramos.
  const instancias: Instancia[] = [];
  for (const t of formato.tipos) {
    const porFranja = ocup.get(t.tipo);
    if (!porFranja) continue;
    const vistos: string[] = [];
    for (const e of t.franjas) for (const p of porFranja.get(e) ?? []) if (!vistos.includes(p)) vistos.push(p);
    const enteros = vistos.filter((p) => t.franjas.every((e) => (porFranja.get(e) ?? []).includes(p)));
    const propias: Instancia[] = enteros.map((p) => ({ tipo: t, slots: Object.fromEntries(t.franjas.map((e) => [e, p])), deducido: [] }));
    for (const e of t.franjas) {
      for (const p of (porFranja.get(e) ?? []).filter((x) => !enteros.includes(x))) {
        const libres = propias.filter((i) => i.slots[e] === null);
        const destino = libres.find((i) => Object.values(i.slots).includes(p)) ?? libres.find((i) => !enteros.some((x) => Object.values(i.slots).includes(x)));
        if (destino) destino.slots[e] = p;
        else propias.push({ tipo: t, slots: Object.fromEntries(t.franjas.map((x) => [x, x === e ? p : null])), deducido: [] });
      }
    }
    instancias.push(...propias);
  }

  const cuenta = (tipo: string) => instancias.filter((i) => i.tipo.tipo === tipo).length;

  // 1. Un nombre sin marca conocida que está en todas las franjas de un turno que falta, lo ocupa.
  if (formato.otrasMarcas === 'deducir') {
    for (const t of formato.tipos) {
      let req = previstas(formato, cobertura, cuenta);
      while (req && cuenta(t.tipo) < req[t.tipo]) {
        const candidato = otros.find((o) => o.franja === t.franjas[0] && t.franjas.every((e) => otros.some((x) => x.franja === e && x.persona === o.persona)));
        if (!candidato) break;
        const p = candidato.persona;
        otros = otros.filter((x) => !(x.persona === p && t.franjas.includes(x.franja)));
        instancias.push({
          tipo: t,
          slots: Object.fromEntries(t.franjas.map((e) => [e, p])),
          deducido: [`«${p}» no lleva una marca conocida y ocupa el ${turno(t)}, que faltaba.`],
        });
        req = previstas(formato, cobertura, cuenta);
      }
    }
  }

  // 2. Las franjas que le faltan a un turno.
  for (const inst of [...instancias]) {
    for (const e of inst.tipo.franjas) {
      if (inst.slots[e] !== null) continue;
      const fr = franja(formato, e);
      const sinMarca = formato.otrasMarcas === 'deducir' ? otros.filter((o) => o.franja === e).sort((a, b) => a.pos - b.pos)[0] : undefined;
      if (sinMarca) {
        inst.slots[e] = sinMarca.persona;
        otros = otros.filter((o) => o !== sinMarca);
        inst.deducido.push(`Al ${turno(inst.tipo)} le faltaba ${enLaFranja(fr)} y la cubre «${sinMarca.persona}», que no lleva una marca conocida.`);
        continue;
      }
      const req = formato.huecos === 'primero' ? previstas(formato, cobertura, cuenta) : null;
      if (req) {
        const cortas = instancias.filter((i) => {
          if (i === inst || i.tipo.tipo === inst.tipo.tipo) return false;
          const llenos = Object.entries(i.slots).filter(([, v]) => v !== null);
          return llenos.length === 1 && llenos[0][0] === e && cuenta(i.tipo.tipo) > req[i.tipo.tipo];
        });
        const nombres = orden.get(e) ?? [];
        cortas.sort((a, b) => nombres.indexOf(a.slots[e] as string) - nombres.indexOf(b.slots[e] as string));
        const elegida = cortas[0];
        if (elegida) {
          const p = elegida.slots[e] as string;
          instancias.splice(instancias.indexOf(elegida), 1);
          inst.slots[e] = p;
          inst.deducido.push(
            `Al ${turno(inst.tipo)} le faltaba ${enLaFranja(fr)} y la cubre «${p}», que es el primero de ${enLaFranja(fr)} y sobraba en el ${turno(elegida.tipo)}.`,
          );
          continue;
        }
      }
      avisos.push({ tipo: 'hueco', fecha: dia.fecha, texto: `El ${turno(inst.tipo)} no tiene a nadie en ${enLaFranja(fr)}.` });
    }
  }

  for (const o of otros) {
    avisos.push({
      tipo: 'sin_marca',
      fecha: dia.fecha,
      texto: `«${o.persona}» está en ${enLaFranja(franja(formato, o.franja))} en ${NOMBRE_FAMILIA[o.color]} y no sé de qué turno es.`,
    });
  }

  // Lo que queda contra lo previsto, para revisarlo; no frena nada.
  const req = previstas(formato, cobertura, cuenta);
  if (req) {
    for (const t of formato.tipos) {
      const n = cuenta(t.tipo);
      if (n < req[t.tipo]) avisos.push({ tipo: 'cobertura', fecha: dia.fecha, texto: `Falta el ${turno(t)}: lo previsto es ${req[t.tipo]} y hay ${n}.` });
      if (n > req[t.tipo]) avisos.push({ tipo: 'cobertura', fecha: dia.fecha, texto: `El ${turno(t)} lleva ${n} personas y lo previsto es ${req[t.tipo]}.` });
    }
  }

  const turnos: TurnoLeido[] = [];
  for (const t of formato.tipos) {
    for (const inst of instancias.filter((i) => i.tipo.tipo === t.tipo)) {
      const turno: TurnoLeido = { tipo: t.tipo, tramos: tramosDe(inst, formato) };
      if (inst.deducido.length) {
        turno.deducido = inst.deducido.join(' ');
        avisos.push({ tipo: 'deducido', fecha: dia.fecha, texto: turno.deducido });
      }
      turnos.push(turno);
    }
  }

  return {
    fecha: dia.fecha,
    clase,
    sombreado: dia.sombreado,
    origen: `${dia.hoja}!${dia.celda}`,
    turnos,
    avisos,
    sinAsignar: otros.map(({ persona, franja: f, color }) => ({ persona, franja: f, color })),
  };
}

/** Una firma por tramo: sirve para comparar dos lecturas del mismo día. */
export function firmas(turnos: TurnoLeido[], persona: (texto: string) => string | null = (x) => x): string[] {
  return turnos
    .flatMap((t) => t.tramos.map((tr) => `${t.tipo}|${tr.persona === null ? '' : persona(tr.persona) ?? `?${tr.persona}`}|${tr.inicio}|${tr.fin}|${tr.diaSiguiente ? 1 : 0}`))
    .sort();
}

function nombreMes(aaaamm: string): string {
  const [a, m] = aaaamm.split('-').map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

const PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'i']);

function tipoTitulo(t: string): string {
  return t
    .toLocaleLowerCase('es-ES')
    .split(' ')
    .map((p, i) => (i > 0 && PARTICULAS.has(p) ? p : p.charAt(0).toLocaleUpperCase('es-ES') + p.slice(1)))
    .join(' ');
}

/**
 * La misma persona sale como «BAUZÀ» el día que hace la guardia y como «Bauzà» el resto: se
 * escribe siempre igual, como sale en minúsculas (o, si nunca sale así, con la inicial en
 * mayúscula). La marca de mayúsculas se conserva en cada línea.
 */
export function canonizarNombres(crudos: DiaCrudo[]): DiaCrudo[] {
  const forma = new Map<string, string>();
  for (const c of crudos) for (const ls of Object.values(c.franjas)) for (const l of ls) if (!l.mayusculas && !forma.has(normalizar(l.texto))) forma.set(normalizar(l.texto), l.texto);
  const canon = (t: string) => forma.get(normalizar(t)) ?? tipoTitulo(t);
  return crudos.map((c) => ({
    ...c,
    franjas: Object.fromEntries(Object.entries(c.franjas).map(([k, ls]) => [k, ls.map((l) => ({ ...l, texto: canon(l.texto) }))])),
  }));
}

/**
 * De los días tal como están en las hojas a la lectura: deduce cada día, junta los que salen en
 * dos hojas (vale la del mes del día y, si no coinciden, se avisa con lo que pone la otra) y
 * marca los días que la planilla trata como festivos y Relevo no.
 */
export function leerDias(
  crudos: DiaCrudo[],
  formato: FormatoPlanilla,
  opciones: { festivos?: Set<string>; cobertura?: CoberturaPlanilla } = {},
): LecturaPlanilla {
  const festivos = opciones.festivos ?? new Set<string>();
  const porFecha = new Map<string, DiaCrudo[]>();
  for (const c of canonizarNombres(crudos)) porFecha.set(c.fecha, [...(porFecha.get(c.fecha) ?? []), c]);

  const dias: DiaLeido[] = [];
  const avisos: AvisoLectura[] = [];
  for (const fecha of [...porFecha.keys()].sort()) {
    const lista = porFecha.get(fecha) ?? [];
    const propio = lista.find((c) => c.mesDeLaHoja === fecha.slice(0, 7)) ?? lista[0];
    const otros = lista.filter((c) => c !== propio);
    const clase = claseDelDia(fecha, festivos, propio.sombreado);
    const leido: DiaLeido = deducirDia(propio, formato, clase, opciones.cobertura?.[clase]);
    for (const otro of otros) {
      const alt = deducirDia(otro, formato, clase, opciones.cobertura?.[clase]);
      if (firmas(alt.turnos).join(';') !== firmas(leido.turnos).join(';')) {
        leido.otraHoja = { origen: alt.origen, turnos: alt.turnos };
        leido.avisos.unshift({
          tipo: 'paginas',
          fecha,
          texto: `El ${fechaCorta(fecha)} no coincide entre el bloque de ${nombreMes(otro.mesDeLaHoja)} y el de ${nombreMes(propio.mesDeLaHoja)}. Vale el de ${nombreMes(propio.mesDeLaHoja)}; puedes elegir el otro.`,
        });
        break;
      }
    }
    if (propio.sombreado && diaSemanaIso(fecha) <= 5 && !festivos.has(fecha)) {
      leido.avisos.unshift({
        tipo: 'festivo',
        fecha,
        texto: `La planilla trata el ${fechaCorta(fecha)} como festivo y en Relevo no lo es. Si lo es, añádelo en Festivos.`,
      });
    }
    dias.push(leido);
  }

  const cuenta = new Map<string, number>();
  for (const d of dias) for (const t of d.turnos) for (const tr of t.tramos) if (tr.persona) cuenta.set(tr.persona, (cuenta.get(tr.persona) ?? 0) + 1);
  const personas = [...cuenta.entries()].map(([texto, tramos]) => ({ texto, tramos })).sort((a, b) => a.texto.localeCompare(b.texto, 'es'));
  for (const d of dias) avisos.push(...d.avisos);
  return { dias, personas, avisos, desde: dias[0]?.fecha ?? null, hasta: dias[dias.length - 1]?.fecha ?? null };
}

/** Lo que muestra el paso «Cómo se lee»: cuántas líneas lleva cada marca. */
export function marcasEncontradas(crudos: DiaCrudo[]): { mayusculas: number; colores: Partial<Record<FamiliaColor, number>> } {
  let mayusculas = 0;
  const colores: Partial<Record<FamiliaColor, number>> = {};
  for (const c of crudos)
    for (const lineas of Object.values(c.franjas))
      for (const l of lineas) {
        if (l.mayusculas) mayusculas++;
        else colores[l.color] = (colores[l.color] ?? 0) + 1;
      }
  return { mayusculas, colores };
}

// ---------- comparar con lo que ya hay en Relevo ----------

export interface TramoRelevo {
  tipo: string;
  /** Id de la persona en Relevo; null si el tramo está sin cubrir. */
  persona: string | null;
  inicio: string;
  fin: string;
  diaSiguiente: boolean;
  estado: 'borrador' | 'publicado' | 'realizado';
  /** Si llegó a este día por un cambio aprobado en Relevo: cuál («permuta aprobada el 03/12/2026»). */
  cambiadoEnRelevo?: string;
}

export type EstadoComparado = 'nuevo' | 'igual' | 'cambia' | 'solo_relevo';

export interface DiaComparado {
  fecha: string;
  estado: EstadoComparado;
  /** Lo que la planilla pone y Relevo no tiene. */
  entran: string[];
  /** Lo que Relevo tiene y la planilla no pone. */
  salen: string[];
  publicado: boolean;
  /** Si lo que saldría vino de un cambio aprobado en Relevo, cuál: ese día se deja como está salvo que se elija la planilla. */
  protegido: string | null;
  decision: 'planilla' | 'relevo';
}

/**
 * Compara la lectura con los turnos que ya hay en Relevo, día por día. Un día sin turnos es
 * nuevo; uno igual no se toca; uno distinto se cambia según la planilla, salvo que lo que
 * quitaría venga de un cambio aprobado en Relevo (permuta, cesión, reparto por tramos): ese
 * se deja como está y se avisa. Las personas se comparan por su id en Relevo.
 */
export function compararConRelevo(
  lectura: LecturaPlanilla,
  relevo: Map<string, TramoRelevo[]>,
  personaDeTexto: (texto: string) => string | null,
): DiaComparado[] {
  const firmaRelevo = (t: TramoRelevo) => `${t.tipo}|${t.persona ?? ''}|${t.inicio}|${t.fin}|${t.diaSiguiente ? 1 : 0}`;
  const salida: DiaComparado[] = [];
  const fechas = new Set<string>(lectura.dias.map((d) => d.fecha));
  if (lectura.desde && lectura.hasta) for (const f of relevo.keys()) if (f >= lectura.desde && f <= lectura.hasta) fechas.add(f);

  for (const fecha of [...fechas].sort()) {
    const dia = lectura.dias.find((d) => d.fecha === fecha);
    const existentes = relevo.get(fecha) ?? [];
    const leidas = dia ? firmas(dia.turnos, personaDeTexto) : [];
    const actuales = existentes.map(firmaRelevo).sort();
    const entran = restar(leidas, actuales);
    const salen = restar(actuales, leidas);
    const publicado = existentes.some((t) => t.estado !== 'borrador');
    let estado: EstadoComparado;
    if (!dia) estado = 'solo_relevo';
    else if (!existentes.length) estado = 'nuevo';
    else if (!entran.length && !salen.length) estado = 'igual';
    else estado = 'cambia';
    const protegido = existentes.find((t) => t.cambiadoEnRelevo && salen.includes(firmaRelevo(t)))?.cambiadoEnRelevo ?? null;
    salida.push({ fecha, estado, entran, salen, publicado, protegido, decision: protegido || estado === 'solo_relevo' ? 'relevo' : 'planilla' });
  }
  return salida;
}

function restar(a: string[], b: string[]): string[] {
  const resto = [...b];
  const fuera: string[] = [];
  for (const x of a) {
    const i = resto.indexOf(x);
    if (i >= 0) resto.splice(i, 1);
    else fuera.push(x);
  }
  return fuera;
}

// ---------- de los turnos al calendario del mes ----------

/** Un tipo de turno como lo pinta Relevo: sigla y color de su paleta, nombre y horario. */
export interface TipoCalendario {
  tipo: string;
  sigla: string;
  nombre: string;
  color: ColorTurno;
  inicio: string;
  fin: string;
  /** Se escribe en negrita: el turno que más se mira (en Miramar, la guardia). */
  destacado?: boolean;
}

export interface TramoCalendario {
  persona: string | null;
  inicio: string;
  fin: string;
}

/** Un turno del día: su tipo y quién lo hace; si va partido, cada tramo con su hora. */
export interface LineaCalendario {
  /** El turno entero en Relevo, para abrirlo desde el calendario. */
  id?: string;
  tipo: TipoCalendario;
  tramos: TramoCalendario[];
}

export interface DiaCalendario {
  fecha: string;
  dia: number;
  /** 1 lunes … 7 domingo. */
  diaSemana: number;
  fueraDeMes: boolean;
  finDeSemana: boolean;
  festivo?: string;
  lineas: LineaCalendario[];
}

/** Cómo está el mes: en borrador (solo lo ven quienes gestionan), tentativo (publicado, falta que lo valide el jefe) o validado. */
export type EstadoMes = { tipo: 'borrador' } | { tipo: 'tentativo' } | { tipo: 'validado'; por: string; el: string };

export interface MesCalendario {
  anio: number;
  /** 1 a 12. */
  mes: number;
  estado: EstadoMes;
  /** Semanas de lunes a domingo, siempre de siete días; los de otro mes van marcados. */
  semanas: DiaCalendario[][];
}

/**
 * El calendario de un mes de la unidad: semanas de lunes a domingo y, en cada día, sus turnos
 * en el orden de los tipos (la guardia primero). Lo usan la vista para imprimir y el Excel, así
 * salen iguales. Los días de otro mes llevan sus turnos si se dan (la última semana trae los
 * primeros días del mes siguiente, como la planilla de Miramar).
 */
export function calendarioMes(
  anio: number,
  mes: number,
  turnosPorDia: Map<string, TurnoLeido[]>,
  tipos: TipoCalendario[],
  festivos: Map<string, string>,
  estado: EstadoMes = { tipo: 'tentativo' },
): MesCalendario {
  const primero = fechaDe(anio, mes - 1, 1);
  const ultimo = fechaDe(anio, mes, 0);
  let lunes = sumarDias(primero, 1 - diaSemanaIso(primero));
  const semanas: DiaCalendario[][] = [];
  while (lunes <= ultimo) {
    const semana: DiaCalendario[] = [];
    for (let j = 0; j < 7; j++) {
      const fecha = sumarDias(lunes, j);
      const turnos = turnosPorDia.get(fecha) ?? [];
      const lineas: LineaCalendario[] = [];
      for (const t of tipos) {
        for (const turno of turnos.filter((x) => x.tipo === t.tipo)) {
          lineas.push({ id: turno.id, tipo: t, tramos: turno.tramos.map((tr) => ({ persona: tr.persona, inicio: tr.inicio, fin: tr.fin })) });
        }
      }
      semana.push({
        fecha,
        dia: Number(fecha.slice(8)),
        diaSemana: j + 1,
        fueraDeMes: fecha.slice(0, 7) !== primero.slice(0, 7),
        finDeSemana: j >= 5,
        festivo: festivos.get(fecha),
        lineas,
      });
    }
    semanas.push(semana);
    lunes = sumarDias(lunes, 7);
  }
  return { anio, mes, estado, semanas };
}

/** «9–15 h», «15–9 h», «9:30–15 h»: el horario de un tramo en corto, para que quepa en el día. */
export function rangoCorto(inicio: string, fin: string): string {
  const corta = (h: string) => {
    const [hh, mm] = h.split(':');
    return `${Number(hh)}${mm === '00' ? '' : `:${mm}`}`;
  };
  return `${corta(inicio)}–${corta(fin)} h`;
}

/** «Coll hasta las 15:00 y Sastre desde las 15:00»: un turno partido en palabras. */
export function textoTramos(tramos: TramoCalendario[]): string {
  if (tramos.length === 1) return tramos[0].persona ?? 'sin cubrir';
  return tramos
    .map((t, i) => {
      const quien = t.persona ?? 'sin cubrir';
      if (i === 0) return `${quien} hasta las ${t.fin}`;
      if (i === tramos.length - 1) return `${quien} desde las ${t.inicio}`;
      return `${quien} de ${t.inicio} a ${t.fin}`;
    })
    .join(tramos.length === 2 ? ' y ' : ', ');
}

/** Los turnos leídos por día, con lo elegido en cada día que salía en dos hojas. */
export function turnosPorDia(lectura: LecturaPlanilla, elegirOtraHoja: Set<string> = new Set()): Map<string, TurnoLeido[]> {
  const m = new Map<string, TurnoLeido[]>();
  for (const d of lectura.dias) m.set(d.fecha, elegirOtraHoja.has(d.fecha) && d.otraHoja ? d.otraHoja.turnos : d.turnos);
  return m;
}
