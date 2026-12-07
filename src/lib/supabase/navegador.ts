'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_CLAVE, SUPABASE_URL } from './config';

let cliente: SupabaseClient | null = null;

/** El cliente del navegador: lleva la sesión en cookies, las mismas que lee el servidor. */
export function clienteNavegador(): SupabaseClient {
  if (!cliente) cliente = createBrowserClient(SUPABASE_URL, SUPABASE_CLAVE);
  return cliente;
}
