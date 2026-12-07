'use client';

// Los festivos del año con lo que hace quien define la cobertura: revisar los del calendario
// público, añadir los locales y los del centro, decir si se repiten cada año y quitar los añadidos.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banner } from '@/componentes/Banner';
import { FestivosAnio, type FestivoVista } from '@/componentes/Festivos';
import { clienteNavegador } from '@/lib/supabase/navegador';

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
  async function hecho(r: PromiseLike<{ error: { message: string } | null }>) {
    setError('');
    const { error: err } = await r;
    if (err) {
      setError(/duplicate key|unique/i.test(err.message) ? 'Ya hay un festivo ese día.' : err.message);
      return;
    }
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
        onConfirmarTodos={() =>
          hecho(
            sb
              .from('festivos')
              .update({ estado: 'confirmado' })
              .in(
                'id',
                p.festivos.filter((f) => f.estado === 'propuesto').map((f) => f.id),
              ),
          )
        }
        onCambiarEstado={(id, estado) => hecho(sb.from('festivos').update({ estado }).eq('id', id))}
        onAnadir={({ fecha, nombre, cadaAnio, ambito }) => {
          const ya = p.festivos.find((f) => f.fecha === fecha);
          if (ya) {
            setError(`Ya hay un festivo ese día: ${ya.nombre}.`);
            return;
          }
          return hecho(sb.from('festivos').insert({ entidad_id: p.entidad, nodo_id: p.nodo, fecha, nombre, ambito, origen: 'manual', estado: 'confirmado', cada_anio: cadaAnio }),
          );
        }}
        onQuitar={(id) => hecho(sb.from('festivos').delete().eq('id', id))}
        onCadaAnio={(id, cadaAnio) => hecho(sb.from('festivos').update({ cada_anio: cadaAnio }).eq('id', id))}
      />
    </>
  );
}
