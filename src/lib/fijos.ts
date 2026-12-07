// Turnos fijos: lo que una persona hace siempre que se da un día (todos los martes, el último sábado
// de cada mes, el sábado antes del primer y el segundo domingo...). Aquí, cómo se dicen en palabras
// y qué partes de un turno se pueden fijar.

import { horaMas } from './fechas';

export const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const DIAS_PLURAL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

export interface FijoVista {
  id: string;
  personaId: string;
  tipoId: string;
  /** 1 lunes … 7 domingo: el día que manda. */
  diaSemana: number;
  /** Cuáles de ese día en el mes (1 a 5, y -1 el último); null: todos. */
  semanas: number[] | null;
  /** Días respecto del que manda: -1 es el día antes. */
  desplazamiento: number;
  /** La parte del turno que hace (HH:MM); null: el turno entero. */
  desdeHora: string | null;
  hastaHora: string | null;
  prioridad: number;
  desde: string;
  hasta: string | null;
  nota: string;
}

export interface FilaFijo {
  id: string;
  persona_id: string;
  tipo_turno_id: string;
  dia_semana: number;
  semanas: number[] | null;
  desplazamiento: number;
  desde_hora: string | null;
  hasta_hora: string | null;
  prioridad: number;
  desde: string;
  hasta: string | null;
  nota: string | null;
}

export const COLUMNAS_FIJO = 'id,persona_id,tipo_turno_id,dia_semana,semanas,desplazamiento,desde_hora,hasta_hora,prioridad,desde,hasta,nota';

export function fijoDeFila(f: FilaFijo): FijoVista {
  return {
    id: f.id,
    personaId: f.persona_id,
    tipoId: f.tipo_turno_id,
    diaSemana: f.dia_semana,
    semanas: f.semanas,
    desplazamiento: f.desplazamiento,
    desdeHora: f.desde_hora ? f.desde_hora.slice(0, 5) : null,
    hastaHora: f.hasta_hora ? f.hasta_hora.slice(0, 5) : null,
    prioridad: f.prioridad,
    desde: f.desde,
    hasta: f.hasta,
    nota: f.nota ?? '',
  };
}

export interface FranjaFijo {
  /** «entero», o «HH:MM-HH:MM». */
  valor: string;
  etiqueta: string;
  desde: string | null;
  hasta: string | null;
}

/** Qué parte de un turno se puede fijar: el turno entero y, en uno de 24 h, la mañana, la tarde y la noche, o la noche. */
export function franjasDe(tipo: { inicio: string; minutos: number }): FranjaFijo[] {
  const lista: FranjaFijo[] = [{ valor: 'entero', etiqueta: 'El turno entero', desde: null, hasta: null }];
  if (tipo.minutos === 1440) {
    const i = tipo.inicio;
    const tarde = horaMas(i, 360);
    const noche = horaMas(i, 720);
    lista.push(
      { valor: `${i}-${tarde}`, etiqueta: `La mañana (${i} a ${tarde})`, desde: i, hasta: tarde },
      { valor: `${tarde}-${i}`, etiqueta: `La tarde y la noche (${tarde} a ${i})`, desde: tarde, hasta: i },
      { valor: `${noche}-${i}`, etiqueta: `La noche (${noche} a ${i})`, desde: noche, hasta: i },
    );
  }
  return lista;
}

function ordinal(n: number): string {
  return n === -1 ? 'último' : `${n}.º`;
}

/** «el 1.º y el 2.º», «el último», «el 1.º, el 3.º y el último». */
function cuales(semanas: number[]): string {
  const orden = [...semanas].sort((a, b) => (a === -1 ? 1 : b === -1 ? -1 : a - b)).map((n) => `el ${ordinal(n)}`);
  return orden.length === 1 ? orden[0] : `${orden.slice(0, -1).join(', ')} y ${orden[orden.length - 1]}`;
}

/** «Todos los martes», «El último sábado de cada mes», «El sábado antes del 1.º y el 2.º domingo de cada mes». */
export function cuandoFijo(f: Pick<FijoVista, 'diaSemana' | 'semanas' | 'desplazamiento'>): string {
  const destino = (((f.diaSemana - 1 + f.desplazamiento) % 7) + 7) % 7;
  if (!f.semanas) return `Todos los ${DIAS_PLURAL[destino]}`;
  const dia = DIAS_SEMANA[f.diaSemana - 1];
  const lista = cuales(f.semanas);
  const del = `del ${lista.replace(/^el /, '')}`;
  let texto: string;
  if (f.desplazamiento === 0) texto = `${lista} ${dia} de cada mes`;
  else if (f.desplazamiento === -1) texto = `el ${DIAS_SEMANA[destino]} antes ${del} ${dia} de cada mes`;
  else {
    const n = Math.abs(f.desplazamiento);
    texto = `${n} ${n === 1 ? 'día' : 'días'} ${f.desplazamiento < 0 ? 'antes' : 'después'} ${del} ${dia} de cada mes`;
  }
  return texto.charAt(0).toLocaleUpperCase('es-ES') + texto.slice(1);
}

/** La parte del turno en palabras, si no es entero: «tarde y noche (15:00 a 09:00)». */
export function parteFijo(f: Pick<FijoVista, 'desdeHora' | 'hastaHora'>, tipo?: { inicio: string; minutos: number }): string | null {
  if (!f.desdeHora || !f.hastaHora) return null;
  const franja = tipo ? franjasDe(tipo).find((x) => x.desde === f.desdeHora && x.hasta === f.hastaHora) : undefined;
  return franja ? franja.etiqueta.charAt(0).toLocaleLowerCase('es-ES') + franja.etiqueta.slice(1) : `de ${f.desdeHora} a ${f.hastaHora}`;
}
