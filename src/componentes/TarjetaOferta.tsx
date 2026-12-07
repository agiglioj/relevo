'use client';

import { useId, type ReactNode } from 'react';
import { CircleCheck, Users } from 'lucide-react';
import type { ColorTurno } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import { Badge } from './Badge';
import { Button } from './Button';
import { EtiquetaTurno } from './EtiquetaTurno';
import s from './TarjetaOferta.module.css';

export interface TarjetaOfertaProps {
  sigla: string;
  color: ColorTurno;
  nombre: string;
  /** «Sábado 12 de diciembre» */
  fecha: string;
  /** «08:00–08:00 +1» */
  horario: string;
  /** «Todo el equipo» o «Para ti y 2 personas más». */
  alcance: string;
  /** Solo lo ve quien gestiona la oferta. */
  interesados?: number;
  /** Debajo de la tarjeta: los interesados con su hora, para quien asigna. */
  children?: ReactNode;
  /** Hora exacta en que te apuntaste: «09:14:32». */
  apuntadoA?: string;
  asignadaA?: string;
  cargando?: boolean;
  onApuntarse?: () => void;
  onBorrarse?: () => void;
}

/** Turno disponible (S06): se marca el interés con la hora exacta y el jefe asigna. */
export function TarjetaOferta(p: TarjetaOfertaProps) {
  const id = useId();
  const apuntado = Boolean(p.apuntadoA);
  return (
    <article className={cx(s.tarjeta, apuntado && s.apuntado)} aria-labelledby={id}>
      <div className={s.head}>
        <EtiquetaTurno sigla={p.sigla} color={p.color} nombre={p.nombre} abierto />
        <h3 id={id} className={s.titulo}>
          {p.nombre}
        </h3>
      </div>
      <p className={s.cuando}>
        {p.fecha} · <span className={cx(s.horario, 'num')}>{p.horario}</span>
      </p>
      <p className={s.meta}>
        <Users aria-hidden="true" />
        {p.interesados != null ? (
          <>
            <span className="num">{p.interesados}</span> {p.interesados === 1 ? 'interesado' : 'interesados'}
            <span className={s.sep} aria-hidden="true">
              ·
            </span>
          </>
        ) : null}
        {p.alcance}
      </p>
      <div className={s.pie}>
        {p.asignadaA ? (
          <Badge tone={p.asignadaA === 'ti' ? 'success' : 'neutral'} icon={<CircleCheck aria-hidden="true" />}>
            {p.asignadaA === 'ti' ? 'Te lo asignaron' : `Asignado a ${p.asignadaA}`}
          </Badge>
        ) : apuntado ? (
          <>
            <span className={s.hora}>
              Te apuntaste a las <span className="num">{p.apuntadoA}</span>
            </span>
            <Button variant="secondary" size="sm" onClick={p.onBorrarse} loading={p.cargando}>
              Me borro
            </Button>
          </>
        ) : p.onApuntarse ? (
          <Button variant="primary" onClick={p.onApuntarse} loading={p.cargando}>
            Me apunto
          </Button>
        ) : null}
      </div>
      {p.children}
    </article>
  );
}
