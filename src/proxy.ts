import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { SUPABASE_CLAVE, SUPABASE_URL } from '@/lib/supabase/config';

// Antes de cada página: renueva la sesión (las cookies de Supabase) y manda a /entrar a quien
// no la tiene. Entrar, confirmar el correo y el calendario suscrito no piden sesión.
const LIBRES = ['/entrar', '/auth/', '/api/calendario/', '/manifest.webmanifest', '/icono', '/icon', '/apple-icon', '/favicon'];

export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_CLAVE, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(aPoner, cabeceras) {
        for (const { name, value } of aPoner) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of aPoner) respuesta.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(cabeceras ?? {})) respuesta.headers.set(k, v);
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const libre = LIBRES.some((p) => request.nextUrl.pathname.startsWith(p));
  if (!data?.claims && !libre) {
    const url = request.nextUrl.clone();
    url.pathname = '/entrar';
    url.search = '';
    if (request.nextUrl.pathname !== '/') url.searchParams.set('volver', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return respuesta;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)'],
};
