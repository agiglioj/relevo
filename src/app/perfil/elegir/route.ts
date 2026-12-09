import { NextResponse, type NextRequest } from 'next/server';
import { contexto } from '@/lib/datos';
import { COOKIE_PERFIL, inicioDePerfil } from '@/lib/perfil';

// Guarda en este dispositivo el perfil elegido, si es uno de los de quien pide, y entra con él.
export async function POST(request: NextRequest) {
  const origen = request.nextUrl.origin;
  const ctx = await contexto();
  if (!ctx) return NextResponse.redirect(new URL('/entrar', origen), { status: 303 });
  const pedido = String((await request.formData()).get('perfil') ?? '');
  const perfil = ctx.perfiles.find((p) => p.valor === pedido);
  if (!perfil) return NextResponse.redirect(new URL('/perfil', origen), { status: 303 });
  const respuesta = NextResponse.redirect(new URL(inicioDePerfil(perfil.tipo), origen), { status: 303 });
  respuesta.cookies.set(COOKIE_PERFIL, perfil.valor, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: request.nextUrl.protocol === 'https:',
    maxAge: 60 * 60 * 24 * 400,
  });
  return respuesta;
}
