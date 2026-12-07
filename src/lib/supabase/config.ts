// Dónde está la base y con qué clave pública se llama. La clave publicable no es secreta: las
// reglas por fila de la base deciden qué ve cada uno. En local apuntan a la pasarela de pruebas.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
export const SUPABASE_CLAVE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
/** Supabase Realtime: en local no hay, y se apaga con NEXT_PUBLIC_TIEMPO_REAL=0. */
export const TIEMPO_REAL = process.env.NEXT_PUBLIC_TIEMPO_REAL !== '0';
