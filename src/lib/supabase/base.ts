import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './tipos';

/** Un cliente de Supabase que conoce las tablas, las vistas y las funciones de la base. */
export type Base = SupabaseClient<Database>;

/**
 * Un objeto que ya es JSON para pasarlo a una función de la base. Hace falta con las interfaces de
 * la app (no tienen firma de índice, así que TypeScript no las da por Json aunque lo sean).
 */
export function comoJson<T extends object>(valor: T): Json {
  return valor as unknown as Json;
}
