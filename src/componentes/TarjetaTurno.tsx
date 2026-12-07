'use client';

import { useId, type ReactNode } from 'react';
import { Clock, History, MapPin, TriangleAlert, UserX } from 'lucide-react';
import type { ColorTurno, EstadoTurno } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import { Badge, type Tono } from './Badge';
import { EtiquetaTurno } from './EtiquetaTurno';
import s from './TarjetaTurno.module.css';

const ESTADO: Partial<Record<EstadoTurno, { texto: string; tono: Tono }>> = {
  borrador: { texto: 'Borrador', tono: 'neutral' },
  realizado: { texto: 'Hecho', tono: 'success' },
  fraccionado: { texto: 'Por tramos', tono: 'accent' },
  anulado: { texto: 'Anulado', tono: 'danger' },
};

export interface Tramo {
  inicio: string;
  fin: string;
  persona: string;
  yo?: boolean;
}

export interface TarjetaTurnoProps {
  sigla: string;
  color: ColorTurno;
  nombre: string;
  /** «Martes 8 de diciembre» */
  fecha: string;
  festivo?: boolean;
  inicio: string;
  fin: string;
  diaSiguiente?: boolean;
  /** «24 h», «7 h» */
  duracion?: string;
  lugar?: string;
  estado?: EstadoTurno;
  /** Cambio en curso: «Permuta con Bruno Sastre, esperando su respuesta». */
  pendiente?: string;
  /** Qué cambió respecto del cuadrante publicado. */
  cambiado?: string;
  /** Regla relativa incumplida, con su detalle. */
  aviso?: string;
  /** Su titular tiene una ausencia aprobada en esas horas: «Por cambiar: tienes vacaciones aprobadas ese día». */
  porCambiar?: string;
  tramos?: Tramo[];
  acciones?: ReactNode;
}

/** Tarjeta de turno: todo lo que una persona necesita saber de un turno, y lo que puede hacer con él. */
export function TarjetaTurno(p: TarjetaTurnoProps) {
  const id = useId();
  const estado = p.estado ? ESTADO[p.estado] : undefined;
  return (
    <article className={cx(s.card, p.estado === 'anulado' && s.anulado)} aria-labelledby={id}>
      <div className={s.head}>
        <EtiquetaTurno
          sigla={p.sigla}
          color={p.color}
          nombre={p.nombre}
          pendiente={Boolean(p.pendiente)}
          fraccionado={Boolean(p.tramos?.length)}
          aviso={Boolean(p.aviso)}
          porCambiar={Boolean(p.porCambiar)}
        />
        <h3 id={id} className={s.nombre}>
          {p.nombre}
        </h3>
        {estado ? <Badge tone={estado.tono}>{estado.texto}</Badge> : null}
      </div>
      <p className={s.fecha}>
        {p.fecha}
        {p.festivo ? <span className={s.festivo}> · festivo</span> : null}
      </p>
      <p className={s.horario}>
        <span className="num">{p.inicio}</span>
        <span aria-hidden="true"> – </span>
        <span className="sr-only"> a </span>
        <span className="num">{p.fin}</span>
        {p.diaSiguiente ? (
          <>
            <span className={s.mas} aria-hidden="true">
              +1
            </span>
            <span className="sr-only"> del día siguiente</span>
          </>
        ) : null}
        {p.duracion ? <span className={s.duracion}>{p.duracion}</span> : null}
      </p>
      {p.lugar ? (
        <p className={s.meta}>
          <MapPin aria-hidden="true" />
          {p.lugar}
        </p>
      ) : null}
      {p.tramos?.length ? (
        <ul className={s.tramos} aria-label="Tramos">
          {p.tramos.map((t) => (
            <li key={`${t.inicio}-${t.persona}`} className={cx(s.tramo, t.yo && s.tramoYo)}>
              <span className="num">
                {t.inicio}–{t.fin}
              </span>
              <span>{t.yo ? `${t.persona} (tú)` : t.persona}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {p.pendiente ? (
        <p className={cx(s.marca, s.pendiente)}>
          <Clock aria-hidden="true" />
          {p.pendiente}
        </p>
      ) : null}
      {p.cambiado ? (
        <p className={cx(s.marca, s.cambiado)}>
          <History aria-hidden="true" />
          {p.cambiado}
        </p>
      ) : null}
      {p.aviso ? (
        <p className={cx(s.marca, s.aviso)}>
          <TriangleAlert aria-hidden="true" />
          {p.aviso}
        </p>
      ) : null}
      {p.porCambiar ? (
        <p className={cx(s.marca, s.porCambiar)}>
          <UserX aria-hidden="true" />
          {p.porCambiar}
        </p>
      ) : null}
      {p.acciones ? <div className={s.acciones}>{p.acciones}</div> : null}
    </article>
  );
}
