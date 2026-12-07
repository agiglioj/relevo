'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { TarjetaOferta } from '@/componentes/TarjetaOferta';
import { clienteNavegador } from '@/lib/supabase/navegador';
import type { ColorTurno } from '@/lib/turnos';
import s from '../app.module.css';

export interface OfertaVista {
  id: string;
  sigla: string;
  color: ColorTurno;
  nombre: string;
  fecha: string;
  horario: string;
  alcance: string;
  abierta: boolean;
  asignadaA?: string;
  apuntadoA?: string;
  /** Solo para quien gestiona: quién se apuntó y a qué hora, en orden. */
  interesados?: Array<{ id: string; nombre: string; hora: string; elegido: boolean }>;
}

export function Oferta({ v, gestiona }: { v: OfertaVista; gestiona: boolean }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState('');
  const [error, setError] = useState('');
  const sb = clienteNavegador();
  async function hacer(clave: string, llamada: PromiseLike<{ error: { message: string } | null }>) {
    setOcupado(clave);
    setError('');
    const { error: err } = await llamada;
    setOcupado('');
    if (err) {
      setError(err.message);
      return;
    }
    router.refresh();
  }
  return (
    <TarjetaOferta
      sigla={v.sigla}
      color={v.color}
      nombre={v.nombre}
      fecha={v.fecha}
      horario={v.horario}
      alcance={v.alcance}
      interesados={gestiona ? (v.interesados?.length ?? 0) : undefined}
      apuntadoA={v.apuntadoA}
      asignadaA={v.asignadaA}
      cargando={ocupado === 'yo'}
      onApuntarse={v.abierta ? () => hacer('yo', sb.rpc('apuntarse', { p_oferta: v.id })) : undefined}
      onBorrarse={() => hacer('yo', sb.rpc('borrarse', { p_oferta: v.id }))}
    >
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      {gestiona && v.abierta ? (
        v.interesados?.length ? (
          <ol className={s.lista} aria-label="Quién se apuntó, por orden">
            {v.interesados.map((x) => (
              <li key={x.id} className={s.acciones}>
                <span>{x.nombre}</span>
                <span className="num">a las {x.hora}</span>
                <Button size="sm" variant="primary" loading={ocupado === x.id} disabled={ocupado !== ''} onClick={() => hacer(x.id, sb.rpc('asignar_oferta', { p_oferta: v.id, p_persona: x.id }))}>
                  Dárselo
                </Button>
              </li>
            ))}
          </ol>
        ) : (
          <p className={s.suave}>Todavía no se apuntó nadie.</p>
        )
      ) : null}
    </TarjetaOferta>
  );
}
