// La agenda personal (S01): lo que cada persona apunta fuera de la unidad, con sus tipos propios
// («Guardia Can Misses» con sigla y color), cuánto dura (horas o días), cómo se reparte por los días
// del calendario y cómo se leen los avisos de descanso al apuntarlo.

import { fechaCorta, fechaLarga, instante, local, sumarDias } from './fechas';
import { horas } from './formato';
import type { ColorTurno } from './turnos';

export interface TipoExterno {
  id: string;
  nombre: string;
  sigla: string;
  color: ColorTurno;
  lugar: string;
  /** «09:00» */
  inicio: string;
  minutos: number;
  trabajo: boolean;
  /** En la unidad menor de la moneda (céntimos de euro). */
  importe: number | null;
  moneda: string | null;
}

export interface FilaTipoExterno {
  id: string;
  nombre: string;
  sigla: string;
  color: ColorTurno;
  lugar: string | null;
  inicio_local: string;
  minutos: number;
  trabajo: boolean;
  importe: number | null;
  moneda: string | null;
}

export const COLUMNAS_TIPO_EXTERNO = 'id,nombre,sigla,color,lugar,inicio_local,minutos,trabajo,importe,moneda';

export function tipoExternoDeFila(f: FilaTipoExterno): TipoExterno {
  return {
    id: f.id,
    nombre: f.nombre,
    sigla: f.sigla,
    color: f.color,
    lugar: f.lugar ?? '',
    inicio: f.inicio_local.slice(0, 5),
    minutos: f.minutos,
    trabajo: f.trabajo,
    importe: f.importe,
    moneda: f.moneda,
  };
}

/** Las monedas que se ofrecen y cuántos decimales tienen. */
export const MONEDAS: Record<string, { nombre: string; decimales: number }> = {
  EUR: { nombre: 'euros', decimales: 2 },
  CLP: { nombre: 'pesos chilenos', decimales: 0 },
  USD: { nombre: 'dólares', decimales: 2 },
};

/** «450» o «450,50» en euros da 45000 o 45050; null si está vacío o no vale. */
export function leerImporte(texto: string, moneda: string): number | null {
  const t = texto.trim().replace(/\./g, '').replace(',', '.');
  if (!t || !/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 10 ** (MONEDAS[moneda]?.decimales ?? 2));
}

/** 45000 en euros da «450»; 45050, «450,50». */
export function textoImporte(importe: number | null, moneda: string | null): string {
  if (importe == null || !moneda) return '';
  const dec = MONEDAS[moneda]?.decimales ?? 2;
  const valor = importe / 10 ** dec;
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(dec).replace('.', ',');
}

/** «450 €», «60.000 CLP». */
export function importeConMoneda(importe: number, moneda: string): string {
  const dec = MONEDAS[moneda]?.decimales ?? 2;
  const n = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: dec }).format(importe / 10 ** dec);
  return moneda === 'EUR' ? `${n} €` : `${n} ${moneda}`;
}

/** 1440 da «24 h»; 4320, «3 días»; 90, «1 h 30 min». */
export function duracionTexto(minutos: number): string {
  if (minutos >= 2880 && minutos % 1440 === 0) return `${minutos / 1440} días`;
  return horas(minutos);
}

/**
 * Dónde termina algo que empieza un día a una hora y dura tantos minutos. Si son días enteros, a
 * la misma hora del reloj (la guardia de 09:00 acaba a las 09:00 aunque cambie la hora); si no,
 * con el tiempo que pasa de verdad.
 */
export function finDe(fecha: string, hora: string, minutos: number, zona: string): { fecha: string; hora: string } {
  if (minutos % 1440 === 0) return { fecha: sumarDias(fecha, minutos / 1440), hora };
  return local(new Date(Date.parse(instante(fecha, hora, zona)) + minutos * 60000), zona);
}

/** Un trozo de algo de la agenda en un día del calendario: la guardia entera, o un día de un congreso. */
export interface TrozoDia {
  fecha: string;
  inicio: string;
  fin: string;
  diaSiguiente: boolean;
  /** Si va por días: «desde las 09:00», «todo el día», «hasta las 18:00». */
  texto?: string;
}

/**
 * Cómo cae algo de la agenda en los días del calendario. Lo que dura hasta 24 h sale en su primer
 * día, con «día siguiente» si acaba el otro; lo que dura más sale en cada día que toca.
 */
export function trozosPorDia(inicioIso: string, finIso: string, zona: string): TrozoDia[] {
  const i = local(inicioIso, zona);
  const f = local(finIso, zona);
  const minutos = (Date.parse(finIso) - Date.parse(inicioIso)) / 60000;
  if (f.fecha === i.fecha || minutos <= 1440) return [{ fecha: i.fecha, inicio: i.hora, fin: f.hora, diaSiguiente: f.fecha > i.fecha }];
  const ultimo = f.hora === '00:00' ? sumarDias(f.fecha, -1) : f.fecha;
  const trozos: TrozoDia[] = [];
  for (let d = i.fecha; d <= ultimo; d = sumarDias(d, 1)) {
    const primero = d === i.fecha;
    const final = d === ultimo;
    const desde = primero ? i.hora : '00:00';
    const hasta = final && f.hora !== '00:00' ? f.hora : '24:00';
    const texto = desde === '00:00' && hasta === '24:00' ? 'todo el día' : primero ? `desde las ${desde}` : `hasta las ${hasta}`;
    trozos.push({ fecha: d, inicio: desde, fin: hasta, diaSiguiente: false, texto });
  }
  return trozos;
}

/** «mar 8 dic · 15:00–22:00», «mar 8 dic · 09:00–09:00 (+1)» o «del lun 5 abr, 09:00, al vie 9 abr, 18:00». */
export function etiquetaEvento(inicioIso: string, finIso: string, zona: string): string {
  const i = local(inicioIso, zona);
  const f = local(finIso, zona);
  const minutos = (Date.parse(finIso) - Date.parse(inicioIso)) / 60000;
  if (f.fecha === i.fecha || minutos <= 1440) return `${fechaCorta(i.fecha)} · ${i.hora}–${f.hora}${f.fecha > i.fecha ? ' (+1)' : ''}`;
  return `Del ${fechaCorta(i.fecha)}, ${i.hora}, al ${fechaCorta(f.fecha)}, ${f.hora}`;
}

/** «Del martes 6 de abril a las 09:00 al miércoles 7 a las 09:00 (24 h)». */
export function resumenEvento(inicio: { fecha: string; hora: string }, fin: { fecha: string; hora: string }, minutos: number): string {
  const dur = duracionTexto(minutos);
  if (fin.fecha === inicio.fecha) return `El ${fechaLarga(inicio.fecha)}, de ${inicio.hora} a ${fin.hora} (${dur}).`;
  const mismoMes = fin.fecha.slice(0, 7) === inicio.fecha.slice(0, 7);
  const finTexto = mismoMes ? fechaLarga(fin.fecha).replace(/ de [a-z]+$/, '') : fechaLarga(fin.fecha);
  return `Del ${fechaLarga(inicio.fecha)} a las ${inicio.hora} al ${finTexto} a las ${fin.hora} (${dur}).`;
}

/** Un aviso de avisos_agenda: con qué choca lo que se va a apuntar. */
export interface AvisoAgenda {
  clase: 'cruce' | 'cruce_agenda' | 'descanso' | 'continuo';
  sigla: string;
  nombre: string;
  inicio: string;
  fin: string;
  medida: number | null;
  limite: number | null;
}

/** El aviso en palabras, para la persona que apunta algo en su agenda. */
export function textoAviso(a: AvisoAgenda, inicioIso: string, zona: string): string {
  const dia = fechaLarga(local(a.inicio, zona).fecha);
  if (a.clase === 'cruce') {
    const i = local(a.inicio, zona);
    const f = local(a.fin, zona);
    return `Se cruza con tu ${a.sigla} del ${dia}, de ${i.hora} a ${f.hora}${f.fecha > i.fecha ? ' del día siguiente' : ''}.`;
  }
  if (a.clase === 'cruce_agenda') return `Se cruza con «${a.nombre}» de tu agenda, ${etiquetaEvento(a.inicio, a.fin, zona).replace(/^Del /, 'del ')}.`;
  if (a.clase === 'descanso') {
    const antes = Date.parse(a.fin) <= Date.parse(inicioIso);
    const entre = antes ? `Entre tu ${a.sigla} del ${dia} y esto` : `Entre esto y tu ${a.sigla} del ${dia}`;
    return `${entre} te quedan ${horas(a.medida ?? 0)} de descanso; en la unidad, el mínimo es ${horas(a.limite ?? 0)}.`;
  }
  return `Con tu ${a.sigla} del ${dia} suman ${horas(a.medida ?? 0)} de trabajo seguidas; en la unidad, el máximo es ${horas(a.limite ?? 0)}.`;
}
