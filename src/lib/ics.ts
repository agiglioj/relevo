// El calendario suscrito en formato iCalendar (RFC 5545), tal como lo sirve la ruta
// /api/calendario/<enlace>.ics. Va aparte de la ruta para poder probarlo.

export interface FilaIcs {
  id: string;
  inicio: string;
  fin: string;
  sigla: string;
  nombre: string;
  unidad: string;
  estado: string;
  actualizado: string;
}

/** 2026-12-08T09:00:00+01:00 -> 20261208T080000Z */
export const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Un texto escapado como pide el formato: la barra invertida, el punto y coma, la coma y los saltos de línea. */
export const textoIcs = (t: string) =>
  t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Corta las líneas de más de 75 octetos; cada continuación empieza con un espacio. */
export function plegar(linea: string): string {
  if (Buffer.byteLength(linea, 'utf8') <= 75) return linea;
  const trozos: string[] = [];
  let actual = '';
  for (const ch of linea) {
    if (Buffer.byteLength(actual + ch, 'utf8') > (trozos.length ? 74 : 75)) {
      trozos.push(actual);
      actual = '';
    }
    actual += ch;
  }
  trozos.push(actual);
  return trozos.join('\r\n ');
}

/** El calendario entero, con saltos CRLF. ahora es el sello de la descarga (DTSTAMP). */
export function calendarioIcs(filas: FilaIcs[], ahora: Date): string {
  const sello = utc(ahora.toISOString());
  const lineas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Relevo//Turnos y guardias//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Mis turnos (Relevo)',
    'X-WR-TIMEZONE:Europe/Madrid',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
  ];
  for (const f of filas) {
    lineas.push(
      'BEGIN:VEVENT',
      `UID:${f.id}@relevo`,
      `DTSTAMP:${sello}`,
      `LAST-MODIFIED:${utc(f.actualizado)}`,
      `DTSTART:${utc(f.inicio)}`,
      `DTEND:${utc(f.fin)}`,
      `SUMMARY:${textoIcs(`${f.sigla} · ${f.nombre}`)}`,
      `LOCATION:${textoIcs(f.unidad)}`,
      `DESCRIPTION:${textoIcs('Turno de Relevo. Si cambia en el cuadrante, cambia aquí solo.')}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }
  lineas.push('END:VCALENDAR');
  return lineas.map(plegar).join('\r\n') + '\r\n';
}
