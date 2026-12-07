'use client';

// Lo que hace el jefe desde la ficha: apuntar horas (sumar o restar con su concepto), pagarlas
// como extra y poner la jornada de contrato. Cada apunte es una fila nueva del libro de horas.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banknote, Clock, NotebookPen } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { FormApunteHoras, FormJornada, type PeriodoJornada } from '@/componentes/Formularios';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../../app.module.css';

export function AccionesFicha(p: {
  persona: { id: string; nombre: string };
  entidad: string;
  autor: string;
  nodo: string;
  estamento: string;
  hoy: string;
  contrato: { id: string; minutos: number; periodo: PeriodoJornada } | null;
  puedeJornada: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<'' | 'sumar' | 'pagar' | 'jornada'>('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const sb = clienteNavegador();

  function abrir(v: typeof abierto) {
    setError('');
    setHecho('');
    setAbierto(v);
  }

  return (
    <section className={s.seccion} aria-label="Acciones">
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      <div className={s.acciones}>
        <Button variant="secondary" icon={<NotebookPen aria-hidden="true" />} onClick={() => abrir('sumar')}>
          Apuntar horas
        </Button>
        <Button variant="secondary" icon={<Banknote aria-hidden="true" />} onClick={() => abrir('pagar')}>
          Pagar como extra
        </Button>
        {p.puedeJornada && p.contrato ? (
          <Button variant="secondary" icon={<Clock aria-hidden="true" />} onClick={() => abrir('jornada')}>
            {p.contrato.minutos ? 'Cambiar la jornada' : 'Poner la jornada'}
          </Button>
        ) : null}
      </div>

      <Dialog
        open={abierto === 'sumar' || abierto === 'pagar'}
        onOpenChange={(v) => !v && setAbierto('')}
        title={abierto === 'pagar' ? `Pagar horas como extra a ${p.persona.nombre}` : `Apuntar horas a ${p.persona.nombre}`}
        kind="sheet"
      >
        <FormApunteHoras
          key={abierto}
          persona={p.persona}
          hoy={p.hoy}
          inicial={abierto === 'pagar' ? 'pagar' : 'sumar'}
          enviando={enviando}
          errorServidor={error || undefined}
          onApuntar={async (v) => {
            setEnviando(true);
            setError('');
            const { error: err } = await sb.from('movimientos').insert({
              entidad_id: p.entidad,
              persona_id: v.personaId,
              nodo_id: p.nodo,
              estamento_id: p.estamento,
              fecha: v.fecha,
              tipo: v.tipo,
              minutos: v.minutos,
              motivo: v.concepto,
              autor_id: p.autor,
            });
            setEnviando(false);
            if (err) {
              setError(err.message);
              return;
            }
            setAbierto('');
            setHecho(v.tipo === 'pago_extra' ? 'Horas pagadas como extra: ya salen de su saldo.' : 'Horas apuntadas en su saldo.');
            router.refresh();
          }}
        />
      </Dialog>

      {p.contrato ? (
        <Dialog open={abierto === 'jornada'} onOpenChange={(v) => !v && setAbierto('')} title={`Jornada de ${p.persona.nombre}`} kind="sheet">
          <FormJornada
            minutos={p.contrato.minutos}
            periodo={p.contrato.periodo}
            enviando={enviando}
            errorServidor={error || undefined}
            onGuardar={async (v) => {
              setEnviando(true);
              setError('');
              const { error: err, count } = await sb
                .from('contratos')
                .update({ jornada_minutos: v.minutos, jornada_periodo: v.periodo }, { count: 'exact' })
                .eq('id', p.contrato!.id);
              setEnviando(false);
              if (err || count === 0) {
                setError(err?.message ?? 'No se pudo guardar: tu cargo no permite cambiar contratos.');
                return;
              }
              setAbierto('');
              setHecho('Jornada guardada.');
              router.refresh();
            }}
          />
        </Dialog>
      ) : null}
    </section>
  );
}
