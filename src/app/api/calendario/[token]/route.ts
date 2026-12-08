import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { calendarioIcs, type FilaIcs } from '@/lib/ics';
import { SUPABASE_CLAVE, SUPABASE_URL } from '@/lib/supabase/config';
import type { Database } from '@/lib/supabase/tipos';

// GET /api/calendario/<enlace>.ics: los turnos publicados de quien tiene el enlace, para que
// Google, Apple u Outlook se suscriban. Sin sesión: la base comprueba la huella del enlace
// (calendario_ics). Un enlace que no vale o que se desactivó da un calendario vacío.
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/i, '').toLowerCase();
  let filas: FilaIcs[] = [];
  if (/^[0-9a-f]{64}$/.test(token)) {
    const sb = createClient<Database>(SUPABASE_URL, SUPABASE_CLAVE, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data } = await sb.rpc('calendario_ics', { p_token: token });
    filas = (data ?? []) as FilaIcs[];
  }
  return new NextResponse(calendarioIcs(filas, new Date()), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="relevo.ics"',
      'Cache-Control': 'private, max-age=300',
    },
  });
}
