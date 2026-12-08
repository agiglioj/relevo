import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { SUPABASE_CLAVE, SUPABASE_URL } from '@/lib/supabase/config';
import type { Database } from '@/lib/supabase/tipos';

// GET /api/calendario/<enlace>.ics: los turnos publicados de quien tiene el enlace, para que
// Google, Apple u Outlook se suscriban. Sin sesión: la base comprueba la huella del enlace
// (calendario_ics). Un enlace que no vale o que se desactivó da un calendario vacío.

interface FilaIcs {
  id: string;
  inicio: string;
  fin: string;
  sigla: string;
  nombre: string;
  unidad: string;
  estado: string;
  actualizado: string;
}

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const texto = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Corta las líneas de más de 75 octetos, como pide el formato (RFC 5545). */
function plegar(linea: string): string {
  const bytes = Buffer.from(linea, 'utf8');
  if (bytes.length <= 75) return linea;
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

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/i, '').toLowerCase();
  let filas: FilaIcs[] = [];
  if (/^[0-9a-f]{64}$/.test(token)) {
    const sb = createClient<Database>(SUPABASE_URL, SUPABASE_CLAVE, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data } = await sb.rpc('calendario_ics', { p_token: token });
    filas = (data ?? []) as FilaIcs[];
  }
  const ahora = utc(new Date().toISOString());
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
      `DTSTAMP:${ahora}`,
      `LAST-MODIFIED:${utc(f.actualizado)}`,
      `DTSTART:${utc(f.inicio)}`,
      `DTEND:${utc(f.fin)}`,
      `SUMMARY:${texto(`${f.sigla} · ${f.nombre}`)}`,
      `LOCATION:${texto(f.unidad)}`,
      `DESCRIPTION:${texto('Turno de Relevo. Si cambia en el cuadrante, cambia aquí solo.')}`,
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT',
    );
  }
  lineas.push('END:VCALENDAR');
  return new NextResponse(lineas.map(plegar).join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="relevo.ics"',
      'Cache-Control': 'private, max-age=300',
    },
  });
}
