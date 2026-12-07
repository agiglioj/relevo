'use client';

// La agenda personal en Mi horario (S01): lo que la persona hace fuera de la unidad. Solo la ve su
// dueño y sale también en su calendario suscrito.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Briefcase, Pencil, Plus } from 'lucide-react';
import { Banner, EmptyState } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { FormActividad, type ActividadExterna } from '@/componentes/Formularios';
import { instante, sumarDias } from '@/lib/fechas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export interface ActividadVista extends ActividadExterna {
  id: string;
  /** «Mar 8 dic · 15:00–22:00» */
  etiqueta: string;
}

export function AgendaPersonal({ actividades, hoy, zona }: { actividades: ActividadVista[]; hoy: string; zona: string }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<ActividadVista | 'nueva' | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const sb = clienteNavegador();

  function abrir(a: ActividadVista | 'nueva') {
    setError('');
    setHecho('');
    setAbierta(a);
  }

  async function guardar(v: ActividadExterna) {
    setEnviando(true);
    setError('');
    const inicio = instante(v.fecha, v.desde, zona);
    const fin = instante(v.hasta <= v.desde ? sumarDias(v.fecha, 1) : v.fecha, v.hasta, zona);
    const fila = { lugar: v.lugar, inicio, fin, nota: v.nota || null };
    const { error: err } = abierta === 'nueva' || !abierta ? await sb.from('turnos_externos').insert(fila) : await sb.from('turnos_externos').update(fila).eq('id', abierta.id);
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setAbierta(null);
    setHecho('Guardado en tu agenda.');
    router.refresh();
  }

  async function borrar() {
    if (!abierta || abierta === 'nueva') return;
    setEnviando(true);
    const { error: err } = await sb.from('turnos_externos').delete().eq('id', abierta.id);
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setAbierta(null);
    setHecho('Borrado de tu agenda.');
    router.refresh();
  }

  return (
    <section className={s.seccion} aria-labelledby="agenda">
      <div className={s.navMes}>
        <h2 id="agenda" className={s.tituloSeccion}>
          Tu agenda fuera de la unidad
        </h2>
        <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" />} onClick={() => abrir('nueva')}>
          Añadir
        </Button>
      </div>
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      {actividades.length ? (
        <ul className={s.menu}>
          {actividades.map((a) => (
            <li key={a.id}>
              <button type="button" className={s.menuItem} onClick={() => abrir(a)}>
                <Briefcase aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>{a.lugar}</span>
                  <span className="num">{a.etiqueta}</span>
                </span>
                <Pencil aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Briefcase />} title="Nada apuntado fuera de la unidad">
          Apunta aquí tus turnos en otros sitios o lo que quieras ver junto a tu horario. Solo lo ves tú, y sale en tu calendario suscrito.
        </EmptyState>
      )}
      <Dialog open={abierta != null} onOpenChange={(v) => !v && setAbierta(null)} title={abierta === 'nueva' ? 'Añadir a tu agenda' : 'Tu agenda'} kind="sheet">
        {abierta ? (
          <FormActividad
            key={abierta === 'nueva' ? 'nueva' : abierta.id}
            inicial={abierta === 'nueva' ? { lugar: '', fecha: hoy, desde: '09:00', hasta: '15:00', nota: '' } : abierta}
            enviando={enviando}
            errorServidor={error || undefined}
            onGuardar={guardar}
            onBorrar={abierta === 'nueva' ? undefined : borrar}
          />
        ) : null}
      </Dialog>
    </section>
  );
}
