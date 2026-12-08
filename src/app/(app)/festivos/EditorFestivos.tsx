'use client';

// Los festivos del año con lo que hace quien define la cobertura: revisar los del calendario
// público, abrir cualquiera para decir su ámbito y si se repite cada año en su fecha, añadir los
// locales y los del centro, y quitar los añadidos.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banner } from '@/componentes/Banner';
import { FestivosAnio, type FestivoGuardado, type FestivoVista } from '@/componentes/Festivos';
import { clienteNavegador } from '@/lib/supabase/navegador';
import type { TablesUpdate } from '@/lib/supabase/tipos';

function mensaje(err: { message: string }) {
  return /duplicate key|unique/i.test(err.message) ? 'Ese día ya es festivo.' : err.message;
}

export function EditorFestivos(p: {
  anio: number;
  lugar: string;
  region: string;
  fuente: string;
  festivos: FestivoVista[];
  puedeRevisar: boolean;
  entidad: string;
  nodo: string;
}) {
  const router = useRouter();
  const [error, setError] = useState('');
  const sb = clienteNavegador();

  async function guardar(f: FestivoGuardado): Promise<string | undefined> {
    if (!f.id) {
      if (!f.fecha || !f.nombre) return 'Falta el día o el nombre del festivo.';
      const { error: err } = await sb
        .from('festivos')
        .insert({ entidad_id: p.entidad, nodo_id: p.nodo, fecha: f.fecha, nombre: f.nombre, ambito: f.ambito, cada_anio: f.cadaAnio, pascua: f.pascua });
      if (err) return mensaje(err);
    } else {
      const cambios: TablesUpdate<'festivos'> = { ambito: f.ambito, cada_anio: f.cadaAnio, pascua: f.pascua };
      if (f.nombre !== undefined) cambios.nombre = f.nombre;
      if (f.fecha !== undefined) cambios.fecha = f.fecha;
      if (f.estado) cambios.estado = f.estado;
      const { data, error: err } = await sb.from('festivos').update(cambios).eq('id', f.id).select('id');
      if (err) return mensaje(err);
      if (!data?.length) return 'No puedes cambiar este festivo: es de un nivel que revisa otra persona.';
    }
    router.refresh();
  }

  async function quitar(id: string): Promise<string | undefined> {
    const { data, error: err } = await sb.from('festivos').delete().eq('id', id).select('id');
    if (err) return mensaje(err);
    if (!data?.length) return 'No puedes quitar este festivo: es de un nivel que revisa otra persona.';
    router.refresh();
  }

  return (
    <>
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      <FestivosAnio
        anio={p.anio}
        lugar={p.lugar}
        region={p.region}
        fuente={p.fuente}
        festivos={p.festivos}
        puedeRevisar={p.puedeRevisar}
        onConfirmarTodos={async () => {
          setError('');
          const ids = p.festivos.filter((f) => f.estado === 'propuesto').map((f) => f.id);
          const { error: err } = await sb.from('festivos').update({ estado: 'confirmado' }).in('id', ids);
          if (err) setError(mensaje(err));
          else router.refresh();
        }}
        onGuardar={guardar}
        onQuitar={quitar}
      />
    </>
  );
}
