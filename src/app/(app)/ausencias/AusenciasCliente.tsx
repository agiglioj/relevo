'use client';

// Avisar de una ausencia o pedirla, registrarla para otra persona (el jefe) y aprobar o rechazar.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Check, UserPlus, X } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { FormAusencia } from '@/componentes/Formularios';
import { COMO_AUSENCIA, type TurnoEnFechas } from '@/lib/ausencias';
import { instante, sumarDias } from '@/lib/fechas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

function mensajeError(texto: string): string {
  if (/ausencias_sin_solape/.test(texto)) return 'Ya hay una ausencia en esas fechas.';
  if (/ausencias_otro_dice_que_es/.test(texto)) return 'Escribe qué es.';
  return texto;
}

export function NuevaAusencia({
  hoy,
  zona,
  entidad,
  misTurnos,
  miembros,
  turnosEquipo,
  conReduccion = false,
}: {
  hoy: string;
  zona: string;
  entidad: string;
  misTurnos: TurnoEnFechas[];
  /** Solo para quien gestiona: a quién se le puede registrar una ausencia. */
  miembros?: Array<{ id: string; nombre: string }>;
  turnosEquipo: Record<string, TurnoEnFechas[]>;
  /** La unidad lleva jornada ordinaria con reducción de jornada. */
  conReduccion?: boolean;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<'' | 'mia' | 'otra'>('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const inicioDia = (f: string) => instante(f, '00:00', zona);
  const sb = clienteNavegador();

  return (
    <section className={s.seccion} aria-label="Nueva ausencia">
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      <div className={s.acciones}>
        <Button
          variant="primary"
          icon={<CalendarPlus aria-hidden="true" />}
          onClick={() => {
            setError('');
            setHecho('');
            setAbierto('mia');
          }}
        >
          Avisar de una ausencia
        </Button>
        {miembros?.length ? (
          <Button
            variant="secondary"
            icon={<UserPlus aria-hidden="true" />}
            onClick={() => {
              setError('');
              setHecho('');
              setAbierto('otra');
            }}
          >
            Registrar la de otra persona
          </Button>
        ) : null}
      </div>
      <Dialog open={abierto !== ''} onOpenChange={(v) => !v && setAbierto('')} title={abierto === 'otra' ? 'Registrar una ausencia' : 'Avisar de una ausencia'} kind="sheet">
        <FormAusencia
          key={abierto}
          hoy={hoy}
          inicioDia={inicioDia}
          conReduccion={conReduccion}
          personas={abierto === 'otra' ? miembros : undefined}
          turnos={abierto === 'otra' ? (id: string) => turnosEquipo[id] ?? [] : misTurnos}
          enviando={enviando}
          errorServidor={error || undefined}
          onEnviar={async (v) => {
            setEnviando(true);
            setError('');
            const inicio = inicioDia(v.desde);
            const fin = inicioDia(sumarDias(v.hasta, 1));
            const detalle = v.detalle || undefined;
            const { error: err } =
              abierto === 'otra'
                ? await sb.rpc('registrar_ausencia', { p_persona: v.personaId, p_tipo: v.tipo, p_inicio: inicio, p_fin: fin, p_detalle: detalle })
                : await sb.rpc('pedir_ausencia', { p_entidad: entidad, p_tipo: v.tipo, p_inicio: inicio, p_fin: fin, p_detalle: detalle });
            setEnviando(false);
            if (err) {
              setError(mensajeError(err.message));
              return;
            }
            setAbierto('');
            const como = COMO_AUSENCIA[v.tipo];
            setHecho(
              abierto === 'otra'
                ? 'Ausencia registrada. A la persona le llega el aviso.'
                : como.directa
                  ? v.tipo === 'no_disponible'
                    ? 'Avisado. Tu jefe ya lo sabe y tus turnos de esas fechas quedan por cubrir.'
                    : 'Avisado. Si se cruza con algún turno, sigue a tu nombre.'
                  : 'Pedido. Te llegará un aviso cuando tu jefe lo resuelva.',
            );
            router.refresh();
          }}
        />
      </Dialog>
    </section>
  );
}

export function BotonesAusencia({ id }: { id: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<'' | 'si' | 'no'>('');
  const [error, setError] = useState('');
  async function resolver(aprueba: boolean) {
    setOcupado(aprueba ? 'si' : 'no');
    setError('');
    const { error: err } = await clienteNavegador().rpc('resolver_ausencia', { p_ausencia: id, p_aprueba: aprueba });
    setOcupado('');
    if (err) {
      setError(err.message);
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
      <Button variant="primary" size="sm" icon={<Check aria-hidden="true" />} loading={ocupado === 'si'} disabled={ocupado !== ''} onClick={() => resolver(true)}>
        Aprobar
      </Button>
      <Button variant="secondary" size="sm" icon={<X aria-hidden="true" />} loading={ocupado === 'no'} disabled={ocupado !== ''} onClick={() => resolver(false)}>
        No aprobar
      </Button>
    </>
  );
}
