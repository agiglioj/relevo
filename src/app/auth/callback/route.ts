import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { clienteServidor } from '@/lib/supabase/servidor';

// El enlace del correo: con el código de un solo uso (?code=) o con el token del correo
// (?token_hash=&type=). Si vale, abre la sesión, une la cuenta con la ficha y entra.
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const volver = url.searchParams.get('volver');
  const destino = volver && volver.startsWith('/') && !volver.startsWith('//') ? volver : '/';
  const sb = await clienteServidor();
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const tipo = url.searchParams.get('type') as EmailOtpType | null;
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && tipo) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type: tipo })).error;
  if (!ok) return NextResponse.redirect(new URL('/entrar?error=enlace', url.origin));
  await sb.rpc('vincular_cuenta');
  return NextResponse.redirect(new URL(destino, url.origin));
}
