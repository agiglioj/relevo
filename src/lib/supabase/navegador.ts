'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Base } from './base';
import type { Database } from './tipos';
import { SUPABASE_CLAVE, SUPABASE_URL } from './config';

let cliente: Base | null = null;

/** El cliente del navegador: lleva la sesión en cookies, las mismas que lee el servidor. */
export function clienteNavegador(): Base {
  if (!cliente) cliente = createBrowserClient<Database>(SUPABASE_URL, SUPABASE_CLAVE);
  return cliente;
}
