// Fechas y horas en la zona de la unidad. La base guarda los instantes en UTC; la app los enseña
// en la hora local de la unidad (Europe/Madrid en el piloto), con los cambios de hora incluidos.

import { MESES } from './planilla';

export const ZONA_POR_DEFECTO = 'Europe/Madrid';

const formatos = new Map<string, Intl.DateTimeFormat>();
function formato(zona: string): Intl.DateTimeFormat {
  let f = formatos.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatos.set(zona, f);
  }
  return f;
}

/** La fecha (AAAA-MM-DD) y la hora (HH:MM) locales de un instante. */
export function local(iso: string | Date, zona = ZONA_POR_DEFECTO): { fecha: string; hora: string } {
  const partes = Object.fromEntries(formato(zona).formatToParts(typeof iso === 'string' ? new Date(iso) : iso).map((p) => [p.type, p.value]));
  return { fecha: `${partes.year}-${partes.month}-${partes.day}`, hora: `${partes.hour}:${partes.minute}` };
}

export function hoy(zona = ZONA_POR_DEFECTO): string {
  return local(new Date(), zona).fecha;
}

export function sumarDias(fecha: string, n: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 1 lunes … 7 domingo. */
export function diaSemana(fecha: string): number {
  return ((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const DIAS_CORTOS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «lunes 7 de diciembre» */
export function fechaLarga(fecha: string): string {
  const [, m, d] = fecha.split('-').map(Number);
  return `${DIAS_LARGOS[diaSemana(fecha) - 1]} ${d} de ${MESES[m - 1]}`;
}

/** «Lunes 7 de diciembre» */
export function fechaLargaMayuscula(fecha: string): string {
  const t = fechaLarga(fecha);
  return t.charAt(0).toLocaleUpperCase('es-ES') + t.slice(1);
}

/** «lun 7 dic» */
export function fechaCorta(fecha: string): string {
  const [, m, d] = fecha.split('-').map(Number);
  return `${DIAS_CORTOS[diaSemana(fecha) - 1]} ${d} ${MESES_CORTOS[m - 1]}`;
}

/** «7 de diciembre de 2026» */
export function fechaConAnio(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${a}`;
}

/** «diciembre de 2026» */
export function nombreMes(anio: number, mes: number): string {
  return `${MESES[mes - 1]} de ${anio}`;
}

export function mesSiguiente(anio: number, mes: number, n = 1): { anio: number; mes: number } {
  const total = anio * 12 + (mes - 1) + n;
  return { anio: Math.floor(total / 12), mes: (total % 12) + 1 };
}

export function primerDia(anio: number, mes: number): string {
  return `${anio}-${String(mes).padStart(2, '0')}-01`;
}

export function ultimoDia(anio: number, mes: number): string {
  const s = mesSiguiente(anio, mes);
  return sumarDias(primerDia(s.anio, s.mes), -1);
}

/** Del lunes de la primera semana al domingo de la última: lo que enseña el calendario del mes. */
export function rejillaDelMes(anio: number, mes: number): { desde: string; hasta: string } {
  const p = primerDia(anio, mes);
  const u = ultimoDia(anio, mes);
  return { desde: sumarDias(p, 1 - diaSemana(p)), hasta: sumarDias(u, 7 - diaSemana(u)) };
}

/** «2026-12» -> { anio: 2026, mes: 12 }, o null si no vale. */
export function leerMes(texto: string | null | undefined): { anio: number; mes: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(texto ?? '');
  if (!m) return null;
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  if (mes < 1 || mes > 12 || anio < 2000 || anio > 2100) return null;
  return { anio, mes };
}

export function claveMes(anio: number, mes: number): string {
  return `${anio}-${String(mes).padStart(2, '0')}`;
}

/** «Hace 5 min», «Hoy, 09:12», «Ayer, 21:40», «3 dic, 10:05». */
export function cuandoFue(iso: string, zona = ZONA_POR_DEFECTO, ahora = new Date()): string {
  const ms = ahora.getTime() - new Date(iso).getTime();
  if (ms < 60_000) return 'Ahora';
  if (ms < 3_600_000) return `Hace ${Math.round(ms / 60_000)} min`;
  const l = local(iso, zona);
  const h = local(ahora, zona).fecha;
  if (l.fecha === h) return `Hoy, ${l.hora}`;
  if (l.fecha === sumarDias(h, -1)) return `Ayer, ${l.hora}`;
  const [, m, d] = l.fecha.split('-').map(Number);
  return `${d} ${MESES_CORTOS[m - 1]}, ${l.hora}`;
}

/** Minutos entre dos horas «HH:MM» de un turno; si el fin no es posterior, acaba al día siguiente. */
export function horaMas(hora: string, minutos: number): string {
  const [h, m] = hora.split(':').map(Number);
  const t = (((h * 60 + m + minutos) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** «hoy a las 09:00», «mañana a las 21:00», «el 9 dic a las 09:00»: un momento por delante. */
export function cuandoSera(iso: string, zona = ZONA_POR_DEFECTO, ahora = new Date()): string {
  const l = local(iso, zona);
  const h = local(ahora, zona).fecha;
  if (l.fecha === h) return `hoy a las ${l.hora}`;
  if (l.fecha === sumarDias(h, 1)) return `mañana a las ${l.hora}`;
  const [, m, d] = l.fecha.split('-').map(Number);
  return `el ${d} ${MESES_CORTOS[m - 1]} a las ${l.hora}`;
}
