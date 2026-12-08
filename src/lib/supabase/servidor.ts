import { createServerClient } from '@supabase/ssr';
import type { Base } from './base';
import type { Database } from './tipos';
import { cookies } from 'next/headers';
import { SUPABASE_CLAVE, SUPABASE_URL } from './config';

/**
 * El cliente del servidor para páginas y rutas: usa la sesión de quien pide, así que valen las
 * reglas por fila. Desde una página no se pueden escribir cookies; las renueva proxy.ts.
 */
export async function clienteServidor(): Promise<Base> {
  const almacen = await cookies();
  return createServerClient<Database>(SUPABASE_URL, SUPABASE_CLAVE, {
    cookies: {
      getAll() {
        return almacen.getAll();
      },
      setAll(aPoner) {
        try {
          for (const { name, value, options } of aPoner) almacen.set(name, value, options);
        } catch {
          // en una página de servidor no se puede: lo hace el proxy en la siguiente petición
        }
      },
    },
  });
}

/** Un mensaje de error de la base que se puede enseñar tal cual (los de las funciones van en español). */
export function mensajeDeError(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return 'Algo falló. Vuelve a intentarlo.';
  if (e.code === 'PGRST301' || e.code === '42501') return 'No tienes permiso para hacer esto.';
  return e.message ?? 'Algo falló. Vuelve a intentarlo.';
}
