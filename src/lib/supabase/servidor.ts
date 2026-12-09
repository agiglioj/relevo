import { createServerClient } from '@supabase/ssr';
import type { Base } from './base';
import type { Database } from './tipos';
import { cookies } from 'next/headers';
import { CABECERA_PERFIL, clavePerfil, COOKIE_PERFIL } from '../perfil';
import { SUPABASE_CLAVE, SUPABASE_URL } from './config';

/**
 * El cliente del servidor para páginas y rutas: usa la sesión de quien pide, así que valen las
 * reglas por fila. Desde una página no se pueden escribir cookies; las renueva proxy.ts.
 * Si hay un perfil elegido, va en la cabecera x-relevo-perfil y la base mira con él (solo quita
 * permisos). El cliente del navegador no la manda: lo que hace el navegador sale de botones que
 * el servidor ya pintó según el perfil.
 */
export async function clienteServidor(): Promise<Base> {
  const almacen = await cookies();
  const perfil = clavePerfil(almacen.get(COOKIE_PERFIL)?.value);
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
    ...(perfil ? { global: { headers: { [CABECERA_PERFIL]: perfil } } } : {}),
  });
}
