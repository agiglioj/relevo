'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { FormRegla, ListaReglas, type ReglaEditada, type ReglaVista } from '@/componentes/Reglas';
import type { FilaRegla } from '@/lib/reglas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export function EditorReglas(p: {
  reglas: ReglaVista[];
  filas: FilaRegla[];
  puede: boolean;
  entidad: string;
  nodo: string;
  estamento: string;
  nombreEstamento: string;
}) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<FilaRegla | 'nueva' | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const sb = clienteNavegador();

  async function guardar(v: ReglaEditada) {
    setEnviando(true);
    setError('');
    const fila = {
      clave: v.clave,
      valores: { minutos: v.minutos },
      dureza: v.dureza,
      compensable: v.dureza === 'relativa' && v.compensable,
      fuente: v.fuente || null,
      vigente_desde: v.desde || null,
      vigente_hasta: v.hasta || null,
      estamento_id: v.todos ? null : p.estamento,
    };
    const { error: err } =
      abierta === 'nueva' || !abierta
        ? await sb.from('reglas').insert({ ...fila, entidad_id: p.entidad, nodo_id: p.nodo })
        : await sb.from('reglas').update({ ...fila, activa: v.activa }).eq('id', abierta.id);
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setAbierta(null);
    setHecho(abierta === 'nueva' ? 'Regla creada: se revisa desde ahora en cada cambio y al publicar.' : 'Regla guardada.');
    router.refresh();
  }

  const inicial: ReglaEditada =
    abierta && abierta !== 'nueva'
      ? {
          clave: abierta.clave,
          minutos: abierta.valores.minutos ?? 0,
          dureza: abierta.dureza,
          compensable: abierta.compensable,
          fuente: abierta.fuente ?? '',
          desde: abierta.vigente_desde ?? '',
          hasta: abierta.vigente_hasta ?? '',
          activa: abierta.activa,
          todos: !abierta.estamento_id,
        }
      : { clave: 'descanso_entre_turnos', minutos: 0, dureza: 'relativa', compensable: false, fuente: '', desde: '', hasta: '', activa: true, todos: false };

  return (
    <>
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      {p.puede ? (
        <div className={s.acciones}>
          <Button
            variant="primary"
            icon={<Plus aria-hidden="true" />}
            onClick={() => {
              setError('');
              setHecho('');
              setAbierta('nueva');
            }}
          >
            Añadir una regla
          </Button>
        </div>
      ) : null}
      <ListaReglas
        reglas={p.reglas}
        onEditar={(id) => {
          setError('');
          setHecho('');
          setAbierta(p.filas.find((x) => x.id === id) ?? null);
        }}
      />
      <Dialog open={abierta != null} onOpenChange={(v) => !v && setAbierta(null)} title={abierta === 'nueva' ? 'Nueva regla' : 'Cambiar la regla'} kind="sheet">
        {abierta ? (
          <FormRegla
            key={abierta === 'nueva' ? 'nueva' : abierta.id}
            inicial={inicial}
            estamento={p.nombreEstamento}
            nueva={abierta === 'nueva'}
            enviando={enviando}
            errorServidor={error || undefined}
            onGuardar={guardar}
          />
        ) : null}
      </Dialog>
    </>
  );
}
