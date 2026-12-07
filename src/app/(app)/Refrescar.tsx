'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { clienteNavegador } from '@/lib/supabase/navegador';
import { TIEMPO_REAL } from '@/lib/supabase/config';

// Tiempo real: cuando cambia un turno, una solicitud o llega un aviso que quien mira puede leer,
// la pantalla se vuelve a pedir. La base solo manda lo que sus reglas dejan ver.
export function Refrescar() {
  const router = useRouter();
  useEffect(() => {
    if (!TIEMPO_REAL) return;
    const sb = clienteNavegador();
    let espera: number | undefined;
    const pedir = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => router.refresh(), 800);
    };
    const canal = sb
      .channel('relevo-cambios')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'turnos' }, pedir)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'solicitudes' }, pedir)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'avisos' }, pedir)
      .subscribe();
    return () => {
      window.clearTimeout(espera);
      void sb.removeChannel(canal);
    };
  }, [router]);
  return null;
}
