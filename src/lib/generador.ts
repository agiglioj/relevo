// Generador de la propuesta del mes para unidades que reparten guardias entre su gente (como un
// hospital público). Cubre cada guardia, respeta los días de contrato de cada uno, las ausencias,
// los turnos que ya hay, los descansos de las reglas y el mínimo y el máximo que pidió cada uno;
// deja en la mañana a todos los que no libran, cuidando el mínimo de la mañana, y reparte
// viernes, sábados, domingos y festivos en proporción a las guardias de cada uno a lo largo del
// año. Lo resuelve como un problema de programación lineal entera con HiGHS, compilado a
// WebAssembly: corre en el servidor de la app, sin servicios externos.
//
// Recibe lo que devuelve la función datos_sugerencia de la base y devuelve los turnos para
// aplicar_sugerencia, con lo que no pudo cumplir. La base vuelve a revisar todo al guardar y al
// publicar: el generador propone, no decide.

import loadHighs from 'highs';

export type DatosSugerencia = {
  zona: string;
  tipos: Array<{ id: string; guardia: boolean; ordinario: boolean }>;
  dias: Array<{ fecha: string; clase: 'laborable' | 'fin_de_semana' | 'festivo'; dia_semana: number }>;
  puestos: Array<{ fecha: string; tipo_turno_id: string; inicio: string; fin: string; requeridas: number; tope: number | null }>;
  personas: Array<{
    id: string;
    nombre: string;
    guardias_min: number | null;
    guardias_max: number | null;
    /** Sus contratos en la unidad que tocan el mes: fuera de ellos no se le pone nada. */
    contratos: Array<{ desde: string; hasta: string | null }>;
  }>;
  ausencias: Array<{ persona_id: string; inicio: string; fin: string }>;
  turnos: Array<{
    persona_id: string | null;
    tipo_turno_id: string;
    inicio: string;
    fin: string;
    de_la_unidad: boolean;
    /** Un puesto sin nadie que sigue en borrador: lo ocupa la propuesta. Uno publicado o en oferta sigue sin cubrir. */
    rellenable: boolean;
  }>;
  /** Los descansos entre turnos y tras un tipo de turno. */
  reglas: Array<{ clave: string; persona_id: string | null; tipo_turno_id: string | null; minutos: number | null }>;
  reparto: Array<Reparto>;
};

export type Reparto = {
  persona_id: string;
  guardias: number;
  viernes: number;
  sabados: number;
  domingos: number;
  festivos: number;
};

export type TurnoPropuesto = { persona_id: string; tipo_turno_id: string; fecha: string };

export type Sugerencia = {
  estado: 'optima' | 'aceptable';
  turnos: TurnoPropuesto[];
  sinCubrir: Array<{ fecha: string; tipo_turno_id: string; faltan: number }>;
  bajoMinimo: Array<{ persona_id: string; guardias: number; minimo: number }>;
  mananaCorta: Array<{ fecha: string; hay: number; minimo: number }>;
  reparto: Reparto[];
  segundos: number;
  /** Lo que vale la propuesta en la función que se minimiza: para comparar propuestas. */
  objetivo: number;
};

export type OpcionesSugerencia = { segundos?: number };

/** Lo que la app enseña de una propuesta ya guardada: cuántos turnos y lo que no se pudo cumplir. */
export type RespuestaSugerencia = {
  estado: 'optima' | 'aceptable';
  guardias: number;
  mananas: number;
  sinCubrir: number;
  bajoMinimo: Array<{ nombre: string; guardias: number; minimo: number }>;
  mananaCorta: Array<{ fecha: string; hay: number; minimo: number }>;
  segundos: number;
};

type Categoria = 'viernes' | 'sabados' | 'domingos' | 'festivos';
const CATEGORIAS: Categoria[] = ['viernes', 'sabados', 'domingos', 'festivos'];

// Cuánto pesa cada cosa en lo que se minimiza. Primero cubrir; después el mínimo de cada uno y
// el de la mañana; después el reparto parejo; y al final, que nadie tenga guardias en días
// seguidos de más y que cada uno quede cerca del centro de lo que pidió.
const PESO = {
  sinCubrir: 100000,
  bajoMinimo: 5000,
  mananaCorta: 1000,
  // la primera guardia de diferencia con lo justo cuesta esto; cada una más, el triple, para que
  // lo que alguien no puede hacer (los viernes de quien libra los viernes) se reparta entre varios
  reparto: 60,
  repartoDeMas: 180,
  aDosDias: 6,
  aTresDias: 2,
  centro: 1,
};

type Guardia = {
  i: number;
  persona: string;
  puesto: number;
  tipo: string;
  fecha: string;
  dia: number;
  inicio: number;
  fin: number;
  categoria: Categoria | null;
};

type Manana = { persona: string; fecha: string; inicio: number; fin: number; bloquean: number[] };

const DIA_MS = 86400000;

function diaNumero(fecha: string): number {
  const [a, m, d] = fecha.split('-').map(Number);
  return Math.round(Date.UTC(a, m - 1, d) / DIA_MS);
}

function fechaLocal(instante: number, zona: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(instante),
  );
}

function numero(x: number): string {
  if (Number.isInteger(x)) return String(x);
  return x.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}

// Una expresión lineal en texto LP, partida en líneas para que ninguna sea eterna.
function expresion(terminos: Array<[number, string]>): string {
  const partes: string[] = [];
  for (const [c, v] of terminos) {
    if (c === 0) continue;
    const signo = c < 0 ? '-' : '+';
    const abs = Math.abs(c);
    partes.push(`${signo} ${abs === 1 ? '' : numero(abs) + ' '}${v}`);
  }
  if (partes.length === 0) return '0 cero';
  const lineas: string[] = [];
  for (let k = 0; k < partes.length; k += 12) lineas.push(partes.slice(k, k + 12).join(' '));
  return lineas.join('\n   ');
}

let highsCargado: ReturnType<typeof loadHighs> | null = null;
function highs() {
  highsCargado ??= loadHighs();
  return highsCargado;
}

export async function sugerirMes(datos: DatosSugerencia, opciones: OpcionesSugerencia = {}): Promise<Sugerencia> {
  const empieza = Date.now();
  const tipos = new Map(datos.tipos.map((t) => [t.id, t]));
  const ordinario = datos.tipos.find((t) => t.ordinario) ?? null;
  const diasMes = new Map(datos.dias.map((d) => [d.fecha, d]));

  const categoriaDe = (fecha: string): Categoria | null => {
    const d = diasMes.get(fecha);
    if (!d) return null;
    if (d.clase === 'festivo' && d.dia_semana < 6) return 'festivos';
    if (d.dia_semana === 5) return 'viernes';
    if (d.dia_semana === 6) return 'sabados';
    if (d.dia_semana === 7) return 'domingos';
    return null;
  };

  // Descanso tras cada tipo de turno y descanso entre bloques, por persona.
  const descansoTras = (persona: string, tipo: string): number => {
    let m = 0;
    for (const r of datos.reglas) {
      if (r.clave !== 'descanso_tras_turno' || r.tipo_turno_id !== tipo || !r.minutos) continue;
      if (r.persona_id && r.persona_id !== persona) continue;
      m = Math.max(m, r.minutos);
    }
    return m * 60000;
  };
  const descansoEntre = (persona: string): number => {
    let m = 0;
    for (const r of datos.reglas) {
      if (r.clave !== 'descanso_entre_turnos' || !r.minutos) continue;
      if (r.persona_id && r.persona_id !== persona) continue;
      m = Math.max(m, r.minutos);
    }
    return m * 60000;
  };
  // ¿Choca hacer a y b, de la misma persona? Se cruzan, o b empieza antes de que termine el
  // descanso que pide a (aunque vaya pegado), o queda un hueco más corto que el descanso entre
  // bloques. Lo mismo al revés.
  const choca = (persona: string, a: { inicio: number; fin: number; tipo: string }, b: { inicio: number; fin: number; tipo: string }) => {
    const [p, s] = a.inicio <= b.inicio ? [a, b] : [b, a];
    if (s.inicio < p.fin) return true;
    const hueco = s.inicio - p.fin;
    if (hueco < descansoTras(persona, p.tipo)) return true;
    const entre = descansoEntre(persona);
    return hueco > 0 && hueco < entre;
  };

  // Lo que ya hay: cuenta para la cobertura y pone límites a cada persona.
  const fijos = datos.turnos
    .filter((t) => t.persona_id)
    .map((t) => ({ persona: t.persona_id as string, tipo: t.tipo_turno_id, inicio: Date.parse(t.inicio), fin: Date.parse(t.fin), unidad: t.de_la_unidad }));
  const fijosDe = new Map<string, typeof fijos>();
  for (const f of fijos) fijosDe.set(f.persona, [...(fijosDe.get(f.persona) ?? []), f]);
  const ausenciasDe = new Map<string, Array<{ inicio: number; fin: number }>>();
  for (const a of datos.ausencias) {
    ausenciasDe.set(a.persona_id, [...(ausenciasDe.get(a.persona_id) ?? []), { inicio: Date.parse(a.inicio), fin: Date.parse(a.fin) }]);
  }
  const libre = (persona: string, x: { inicio: number; fin: number; tipo: string }) =>
    !(ausenciasDe.get(persona) ?? []).some((a) => a.inicio < x.fin && a.fin > x.inicio) &&
    !(fijosDe.get(persona) ?? []).some((f) => choca(persona, f, x));
  // Solo los días de su contrato en la unidad: quien entra o sale a mitad de mes no tiene turnos fuera.
  const contratosDe = new Map(datos.personas.map((p) => [p.id, p.contratos]));
  const enContrato = (persona: string, fecha: string) =>
    (contratosDe.get(persona) ?? []).some((c) => c.desde <= fecha && (c.hasta === null || c.hasta >= fecha));
  // Los puestos sin nadie que la propuesta no ocupa (publicados o en oferta): ya están, y siguen sin cubrir.
  const huecos = datos.turnos
    .filter((t) => !t.persona_id && t.de_la_unidad && !t.rellenable)
    .map((t) => ({ tipo: t.tipo_turno_id, inicio: Date.parse(t.inicio) }));

  const puestos = datos.puestos.map((p, k) => {
    const inicio = Date.parse(p.inicio);
    const huecosAqui = huecos.filter((h) => h.tipo === p.tipo_turno_id && h.inicio === inicio).length;
    return {
      k,
      fecha: p.fecha,
      tipo: p.tipo_turno_id,
      inicio,
      fin: Date.parse(p.fin),
      requeridas: p.requeridas,
      tope: p.tope,
      huecos: huecosAqui,
      ya: fijos.filter((f) => f.unidad && f.tipo === p.tipo_turno_id && f.inicio === inicio).length + huecosAqui,
    };
  });
  const puestosGuardia = puestos.filter((p) => tipos.get(p.tipo)?.guardia && (p.requeridas > 0 || (p.tope ?? 0) > 0));
  const puestosManana = ordinario ? puestos.filter((p) => p.tipo === ordinario.id) : [];
  const mananaDel = new Map(puestosManana.map((p) => [p.fecha, p]));

  const limite = new Map(
    datos.personas.map((p) => [p.id, { min: p.guardias_min ?? 0, max: p.guardias_max ?? 0, pidio: p.guardias_max !== null }]),
  );

  // Guardias ya puestas de cada persona en el mes, por clase de día.
  const yaDe = new Map<string, Record<Categoria | 'total', number>>();
  for (const f of fijos) {
    if (!f.unidad || !tipos.get(f.tipo)?.guardia) continue;
    const fecha = fechaLocal(f.inicio, datos.zona);
    if (!diasMes.has(fecha)) continue;
    const r = yaDe.get(f.persona) ?? { total: 0, viernes: 0, sabados: 0, domingos: 0, festivos: 0 };
    r.total += 1;
    const c = categoriaDe(fecha);
    if (c) r[c] += 1;
    yaDe.set(f.persona, r);
  }

  // Candidatas: cada guardia del mes para cada persona que pidió guardias y está libre.
  const guardias: Guardia[] = [];
  for (const p of puestosGuardia) {
    const cupo = (p.tope ?? p.requeridas) - p.ya;
    if (cupo <= 0) continue;
    for (const persona of datos.personas) {
      const l = limite.get(persona.id);
      if (!l || l.max <= (yaDe.get(persona.id)?.total ?? 0)) continue;
      const x = { inicio: p.inicio, fin: p.fin, tipo: p.tipo };
      if (!enContrato(persona.id, p.fecha) || !libre(persona.id, x)) continue;
      guardias.push({
        i: guardias.length,
        persona: persona.id,
        puesto: p.k,
        tipo: p.tipo,
        fecha: p.fecha,
        dia: diaNumero(p.fecha),
        inicio: p.inicio,
        fin: p.fin,
        categoria: categoriaDe(p.fecha),
      });
    }
  }

  // La mañana de cada persona cada día laborable: va si está libre, salvo que una guardia que se
  // le ponga se la quite (el saliente, el descanso tras la de fin de semana).
  const mananas: Manana[] = [];
  const mananaDe = new Map<string, Manana>();
  const yaManana = new Map<string, number>();
  for (const p of puestosManana) {
    for (const persona of datos.personas) {
      const fija = (fijosDe.get(persona.id) ?? []).some((f) => f.unidad && f.tipo === p.tipo && f.inicio === p.inicio);
      if (fija) {
        yaManana.set(p.fecha, (yaManana.get(p.fecha) ?? 0) + 1);
        continue;
      }
      if (!enContrato(persona.id, p.fecha) || !libre(persona.id, { inicio: p.inicio, fin: p.fin, tipo: p.tipo })) continue;
      const m: Manana = { persona: persona.id, fecha: p.fecha, inicio: p.inicio, fin: p.fin, bloquean: [] };
      mananas.push(m);
      mananaDe.set(`${persona.id}|${p.fecha}`, m);
    }
  }
  const guardiasDe = new Map<string, Guardia[]>();
  for (const g of guardias) guardiasDe.set(g.persona, [...(guardiasDe.get(g.persona) ?? []), g]);
  for (const m of mananas) {
    for (const g of guardiasDe.get(m.persona) ?? []) {
      if (Math.abs(g.inicio - m.inicio) > 4 * DIA_MS) continue;
      if (choca(m.persona, { ...m, tipo: ordinario!.id }, g)) m.bloquean.push(g.i);
    }
  }

  // La guardia que empieza cuando termina la mañana es la continuación del día: quien la hace
  // tiene que haber hecho la mañana. Si esa mañana no puede ser, la guardia tampoco.
  const continua = (g: Guardia) => {
    const m = mananaDel.get(g.fecha);
    return !!m && m.fin === g.inicio;
  };
  const guardiasValidas = guardias.filter((g) => {
    if (!continua(g)) return true;
    const fija = (fijosDe.get(g.persona) ?? []).some((f) => f.unidad && f.tipo === ordinario!.id && f.fin === g.inicio);
    return fija || mananaDe.has(`${g.persona}|${g.fecha}`);
  });
  const valida = new Set(guardiasValidas.map((g) => g.i));
  for (const m of mananas) m.bloquean = m.bloquean.filter((i) => valida.has(i));

  // El modelo.
  const x = (i: number) => `x${i}`;
  const restricciones: string[] = [];
  const objetivo: Array<[number, string]> = [];
  const continuas: string[] = [];
  const acotadas: string[] = [];
  const nueva = (nombre: string) => {
    continuas.push(nombre);
    return nombre;
  };

  // Cada guardia, cubierta; sin pasar del tope.
  const porPuesto = new Map<number, Guardia[]>();
  for (const g of guardiasValidas) porPuesto.set(g.puesto, [...(porPuesto.get(g.puesto) ?? []), g]);
  const huecoDe = new Map<number, string>();
  for (const p of puestosGuardia) {
    const lista = porPuesto.get(p.k) ?? [];
    const falta = p.requeridas - p.ya;
    const tope = (p.tope ?? p.requeridas) - p.ya;
    if (falta > 0) {
      const s = nueva(`s${p.k}`);
      huecoDe.set(p.k, s);
      objetivo.push([PESO.sinCubrir, s]);
      restricciones.push(`${expresion([...lista.map((g) => [1, x(g.i)] as [number, string]), [1, s]])} >= ${falta}`);
    }
    if (lista.length > 0) restricciones.push(`${expresion(lista.map((g) => [1, x(g.i)]))} <= ${Math.max(tope, 0)}`);
  }

  // Dos guardias que chocan (el descanso de una pisa la otra), nunca a la vez. Y el reparto en el
  // tiempo: dos guardias a dos o tres días de distancia cuestan un poco.
  for (const lista of guardiasDe.values()) {
    const propias = lista.filter((g) => valida.has(g.i)).sort((a, b) => a.inicio - b.inicio);
    for (let a = 0; a < propias.length; a++) {
      for (let b = a + 1; b < propias.length; b++) {
        const ga = propias[a];
        const gb = propias[b];
        const distancia = gb.dia - ga.dia;
        if (distancia > 3) break;
        if (ga.puesto === gb.puesto) continue;
        if (choca(ga.persona, ga, gb)) {
          restricciones.push(`${x(ga.i)} + ${x(gb.i)} <= 1`);
        } else if (distancia >= 2) {
          const z = nueva(`z${ga.i}_${gb.i}`);
          objetivo.push([distancia === 2 ? PESO.aDosDias : PESO.aTresDias, z]);
          restricciones.push(`${z} - ${x(ga.i)} - ${x(gb.i)} >= -1`);
        }
      }
    }
  }

  // La mañana: a lo sumo una guardia se la quita a cada persona; la guardia que continúa el día
  // pide esa mañana; y cada día laborable, el mínimo de la mañana (si no se puede, la falta queda
  // a la vista).
  const continuaciones = new Map<string, number[]>();
  for (const g of guardiasValidas) {
    if (!continua(g) || !mananaDe.has(`${g.persona}|${g.fecha}`)) continue;
    const k = `${g.persona}|${g.fecha}`;
    continuaciones.set(k, [...(continuaciones.get(k) ?? []), g.i]);
  }
  for (const m of mananas) {
    const propias = continuaciones.get(`${m.persona}|${m.fecha}`) ?? [];
    if (m.bloquean.length > 1 || (m.bloquean.length > 0 && propias.length > 0)) {
      for (const c of propias.length > 0 ? propias : [null]) {
        const terminos: Array<[number, string]> = m.bloquean.map((i) => [1, x(i)]);
        if (c !== null) terminos.push([1, x(c)]);
        restricciones.push(`${expresion(terminos)} <= 1`);
      }
    }
  }
  for (const p of puestosManana) {
    const delDia = mananas.filter((m) => m.fecha === p.fecha);
    const ya = yaManana.get(p.fecha) ?? 0;
    const objetivoDia = p.requeridas - ya - delDia.length;
    // hay = ya + Σ (1 − Σ bloquean) >= requeridas − v
    const terminos: Array<[number, string]> = [];
    for (const m of delDia) for (const i of m.bloquean) terminos.push([-1, x(i)]);
    const v = nueva(`v${p.k}`);
    objetivo.push([PESO.mananaCorta, v]);
    terminos.push([1, v]);
    restricciones.push(`${expresion(terminos)} >= ${objetivoDia}`);
  }

  // Mínimo y máximo de cada persona, y cerca del centro de lo que pidió.
  const totalDe = new Map<string, Array<[number, string]>>();
  for (const g of guardiasValidas) totalDe.set(g.persona, [...(totalDe.get(g.persona) ?? []), [1, x(g.i)]]);
  for (const persona of datos.personas) {
    const l = limite.get(persona.id)!;
    if (!l.pidio) continue;
    const ya = yaDe.get(persona.id)?.total ?? 0;
    const terminos = totalDe.get(persona.id) ?? [];
    if (terminos.length > 0) restricciones.push(`${expresion(terminos)} <= ${Math.max(l.max - ya, 0)}`);
    if (l.min - ya > 0) {
      const u = nueva(`u_${persona.id.replace(/-/g, '')}`);
      objetivo.push([PESO.bajoMinimo, u]);
      restricciones.push(`${expresion([...terminos, [1, u]])} >= ${l.min - ya}`);
    }
    if (terminos.length > 0) {
      const centro = (l.min + l.max) / 2 - ya;
      const mas = nueva(`cm_${persona.id.replace(/-/g, '')}`);
      const menos = nueva(`cn_${persona.id.replace(/-/g, '')}`);
      objetivo.push([PESO.centro, mas], [PESO.centro, menos]);
      restricciones.push(`${expresion([...terminos, [-1, mas], [1, menos]])} = ${numero(centro)}`);
    }
  }

  // El reparto del año: los viernes, sábados, domingos y festivos de cada uno, en proporción a
  // sus guardias. La proporción es la del año, contando las guardias que pide este mes.
  const repartoAntes = new Map(datos.reparto.map((r) => [r.persona_id, r]));
  const plazas = { total: 0, viernes: 0, sabados: 0, domingos: 0, festivos: 0 };
  for (const p of puestosGuardia) {
    plazas.total += p.requeridas;
    const c = categoriaDe(p.fecha);
    if (c) plazas[c] += p.requeridas;
  }
  const sumaAntes = { total: 0, viernes: 0, sabados: 0, domingos: 0, festivos: 0 };
  for (const r of datos.reparto) {
    sumaAntes.total += r.guardias;
    for (const c of CATEGORIAS) sumaAntes[c] += r[c];
  }
  for (const persona of datos.personas) {
    const lista = (guardiasDe.get(persona.id) ?? []).filter((g) => valida.has(g.i));
    if (lista.length === 0) continue;
    const antes = repartoAntes.get(persona.id);
    const ya = yaDe.get(persona.id) ?? { total: 0, viernes: 0, sabados: 0, domingos: 0, festivos: 0 };
    const totalAntes = (antes?.guardias ?? 0) + ya.total;
    for (const c of CATEGORIAS) {
      const total = sumaAntes.total + plazas.total;
      if (total === 0 || sumaAntes[c] + plazas[c] === 0) continue;
      const r = (sumaAntes[c] + plazas[c]) / total;
      const base = (antes?.[c] ?? 0) + ya[c] - r * totalAntes;
      const terminos: Array<[number, string]> = lista.map((g) => [(g.categoria === c ? 1 : 0) - r, x(g.i)]);
      const id = persona.id.replace(/-/g, '');
      const e = nueva(`e${c[0]}_${id}`);
      const f = nueva(`f${c[0]}_${id}`);
      objetivo.push([PESO.reparto, e], [PESO.repartoDeMas, f]);
      acotadas.push(e);
      // e + f >= base + Σ coef x   y   e + f >= −(base + Σ coef x), con e entre 0 y 1
      restricciones.push(`${expresion([[1, e], [1, f], ...terminos.map(([k, v]) => [-k, v] as [number, string])])} >= ${numero(base)}`);
      restricciones.push(`${expresion([[1, e], [1, f], ...terminos])} >= ${numero(-base)}`);
    }
  }

  const binarias = guardiasValidas.map((g) => x(g.i));
  const lp = [
    'minimize',
    ` obj: ${expresion(objetivo)}`,
    'subject to',
    ...restricciones.map((r) => ` ${r}`),
    'bounds',
    ' cero = 0',
    ...acotadas.map((v) => ` ${v} <= 1`),
    'binary',
    ...Array.from({ length: Math.ceil(binarias.length / 20) }, (_, k) => ' ' + binarias.slice(k * 20, k * 20 + 20).join(' ')),
    'end',
  ].join('\n');

  const solver = await highs();
  const resultado = solver.solve(lp, {
    output_flag: false,
    time_limit: opciones.segundos ?? 20,
    mip_rel_gap: 0.02,
  });
  const estado = resultado.Status;
  const valor = (v: string) => (resultado.Columns as Record<string, { Primal?: number }>)[v]?.Primal ?? 0;
  if (estado !== 'Optimal' && !(estado === 'Time limit reached' && binarias.every((v) => v in resultado.Columns))) {
    throw new Error(`El generador no encontró una propuesta (${estado}).`);
  }

  // La propuesta: las guardias elegidas y las mañanas que no quita ninguna.
  const elegidas = new Set(guardiasValidas.filter((g) => valor(x(g.i)) > 0.5).map((g) => g.i));
  const turnos: TurnoPropuesto[] = guardiasValidas
    .filter((g) => elegidas.has(g.i))
    .map((g) => ({ persona_id: g.persona, tipo_turno_id: g.tipo, fecha: g.fecha }));
  const hayManana = new Map<string, number>();
  for (const m of mananas) {
    if (m.bloquean.some((i) => elegidas.has(i))) continue;
    turnos.push({ persona_id: m.persona, tipo_turno_id: ordinario!.id, fecha: m.fecha });
    hayManana.set(m.fecha, (hayManana.get(m.fecha) ?? 0) + 1);
  }

  const sinCubrir = puestosGuardia
    .map((p) => ({ fecha: p.fecha, tipo_turno_id: p.tipo, faltan: Math.round(valor(huecoDe.get(p.k) ?? '')) + p.huecos }))
    .filter((s) => s.faltan > 0);
  const mananaCorta = puestosManana
    .map((p) => ({ fecha: p.fecha, hay: (yaManana.get(p.fecha) ?? 0) + (hayManana.get(p.fecha) ?? 0), minimo: p.requeridas }))
    .filter((m) => m.hay < m.minimo);
  const reparto: Reparto[] = [];
  const bajoMinimo: Sugerencia['bajoMinimo'] = [];
  for (const persona of datos.personas) {
    const antes = repartoAntes.get(persona.id);
    const ya = yaDe.get(persona.id) ?? { total: 0, viernes: 0, sabados: 0, domingos: 0, festivos: 0 };
    const mias = guardiasValidas.filter((g) => g.persona === persona.id && elegidas.has(g.i));
    const r: Reparto = {
      persona_id: persona.id,
      guardias: (antes?.guardias ?? 0) + ya.total + mias.length,
      viernes: 0,
      sabados: 0,
      domingos: 0,
      festivos: 0,
    };
    for (const c of CATEGORIAS) r[c] = (antes?.[c] ?? 0) + ya[c] + mias.filter((g) => g.categoria === c).length;
    if (r.guardias > 0) reparto.push(r);
    const l = limite.get(persona.id)!;
    if (l.pidio && ya.total + mias.length < l.min) bajoMinimo.push({ persona_id: persona.id, guardias: ya.total + mias.length, minimo: l.min });
  }

  return {
    estado: estado === 'Optimal' ? 'optima' : 'aceptable',
    turnos,
    sinCubrir,
    bajoMinimo,
    mananaCorta,
    reparto,
    segundos: (Date.now() - empieza) / 1000,
    objetivo: resultado.ObjectiveValue,
  };
}
