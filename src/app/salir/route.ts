import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_PERFIL } from '@/lib/perfil';
import { clienteServidor } from '@/lib/supabase/servidor';

// Cierra la sesión y olvida el perfil elegido en este dispositivo: al volver a entrar se elige otra vez.
export async function POST(request: NextRequest) {
  const sb = await clienteServidor();
  await sb.auth.signOut();
  const respuesta = NextResponse.redirect(new URL('/entrar', request.nextUrl.origin), { status: 303 });
  respuesta.cookies.delete(COOKIE_PERFIL);
  return respuesta;
}
