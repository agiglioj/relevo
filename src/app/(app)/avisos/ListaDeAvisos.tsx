'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ListaAvisos, type AvisoVista } from '@/componentes/Avisos';
import { clienteNavegador } from '@/lib/supabase/navegador';

/** Los avisos sin leer se marcan como vistos al abrir la pantalla (se siguen viendo destacados hasta salir). */
export function ListaDeAvisos({ avisos }: { avisos: AvisoVista[] }) {
  const router = useRouter();
  const sinLeer = avisos.filter((a) => !a.leido).map((a) => a.id);
  async function marcar(ids: string[]) {
    if (!ids.length) return;
    await clienteNavegador().from('avisos').update({ visto_en: new Date().toISOString() }).in('id', ids);
  }
  useEffect(() => {
    const t = window.setTimeout(() => void marcar(sinLeer), 1500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sinLeer.join(',')]);
  return (
    <ListaAvisos
      avisos={avisos}
      onMarcarTodo={async () => {
        await marcar(sinLeer);
        router.refresh();
      }}
    />
  );
}
