// Fechas y horas en la zona de la unidad. La base guarda los instantes en UTC; la app los enseña
// en la hora local de la unidad (Europe/Madrid en el piloto), con los cambios de hora incluidos.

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

/**
 * El instante (ISO, UTC) de una fecha y hora locales de la unidad: «2026-12-08» a las «00:00» en
 * Madrid es «2026-12-07T23:00:00.000Z». Si esa hora no existe por el cambio de hora, da la más cercana.
 */
export function instante(fecha: string, hora = '00:00', zona = ZONA_POR_DEFECTO): string {
  const [a, m, d] = fecha.split('-').map(Number);
  const [h, mi] = hora.split(':').map(Number);
  const deseado = Date.UTC(a, m - 1, d, h, mi);
  let t = deseado;
  for (let i = 0; i < 3; i++) {
    const l = local(new Date(t), zona);
    const [la, lm, ld] = l.fecha.split('-').map(Number);
    const [lh, lmi] = l.hora.split(':').map(Number);
    const visto = Date.UTC(la, lm - 1, ld, lh, lmi);
    if (visto === deseado) break;
    t += deseado - visto;
  }
  return new Date(t).toISOString();
}

export function hoy(zona = ZONA_POR_DEFECTO): string {
  return local(new Date(), zona).fecha;
}

export function sumarDias(fecha: string, n: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** El domingo de Pascua de un año (calendario gregoriano, algoritmo de Meeus, Jones y Butcher): «2027-03-28». */
export function domingoDePascua(anio: number): string {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Días de una fecha respecto del domingo de Pascua de su año: el Jueves Santo da -3. */
export function diasDesdePascua(fecha: string): number {
  return Math.round((Date.parse(`${fecha}T12:00:00Z`) - Date.parse(`${domingoDePascua(Number(fecha.slice(0, 4)))}T12:00:00Z`)) / 86400000);
}

/**
 * El día en que cae un festivo en un año: el suyo, o si se repite, el mismo día del año o el mismo
 * respecto de la Pascua de ese año. null si ese año no cae.
 */
export function festivoEnAnio(f: { fecha: string; cadaAnio: boolean; pascua: number | null }, anio: number): string | null {
  const base = Number(f.fecha.slice(0, 4));
  if (anio === base) return f.fecha;
  if (!f.cadaAnio || anio < base) return null;
  return f.pascua == null ? `${anio}${f.fecha.slice(4)}` : sumarDias(domingoDePascua(anio), f.pascua);
}

/** 1 lunes … 7 domingo. */
export function diaSemana(fecha: string): number {
  return ((new Date(`${fecha}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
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

/** «el 8 de diciembre», «del 8 al 10 de diciembre» o «del 30 de diciembre al 2 de enero» (ambos días incluidos). */
export function rangoFechas(desde: string, hasta: string): string {
  const [, m1, d1] = desde.split('-').map(Number);
  const [a2, m2, d2] = hasta.split('-').map(Number);
  const a1 = Number(desde.slice(0, 4));
  const anio = a1 !== a2 ? ` de ${a2}` : '';
  if (desde === hasta) return `el ${d1} de ${MESES[m1 - 1]}`;
  if (m1 === m2 && a1 === a2) return `del ${d1} al ${d2} de ${MESES[m2 - 1]}`;
  return `del ${d1} de ${MESES[m1 - 1]}${a1 !== a2 ? ` de ${a1}` : ''} al ${d2} de ${MESES[m2 - 1]}${anio}`;
}

/**
 * Un periodo de días, como se dice de una reducción o de lo que pide alguien para el año: «para
 * todo 2027», «en febrero de 2027», «de abril a diciembre de 2027» si va de meses enteros, y si
 * no «del 15 de marzo al 31 de diciembre de 2027».
 */
export function textoPeriodo(desde: string, hasta: string): string {
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2] = hasta.split('-').map(Number);
  if (d1 === 1 && sumarDias(hasta, 1).endsWith('-01')) {
    if (a1 === a2 && m1 === 1 && m2 === 12) return `para todo ${a1}`;
    if (a1 === a2 && m1 === m2) return `en ${MESES[m1 - 1]} de ${a1}`;
    return a1 === a2 ? `de ${MESES[m1 - 1]} a ${MESES[m2 - 1]} de ${a1}` : `de ${MESES[m1 - 1]} de ${a1} a ${MESES[m2 - 1]} de ${a2}`;
  }
  const ini = a1 === a2 ? fechaConAnio(desde).replace(/ de \d{4}$/, '') : fechaConAnio(desde);
  return `del ${ini} al ${fechaConAnio(hasta)}`;
}

/** Los días locales que cubre un intervalo [inicio, fin): el último es el de fin menos un instante. */
export function diasDe(inicioIso: string, finIso: string, zona = ZONA_POR_DEFECTO): { desde: string; hasta: string } {
  return { desde: local(inicioIso, zona).fecha, hasta: local(new Date(Date.parse(finIso) - 1), zona).fecha };
}
