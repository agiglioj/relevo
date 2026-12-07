'use client';

import { useId, type ReactNode } from 'react';
import { ArrowLeftRight, ArrowRight, Clock, Split } from 'lucide-react';
import { NOMBRE_SOLICITUD, type ColorTurno, type EstadoSolicitud, type TipoSolicitud } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import { Badge, type Tono } from './Badge';
import { Button } from './Button';
import { EtiquetaTurno } from './EtiquetaTurno';
import s from './Solicitudes.module.css';

export interface TurnoRef {
  sigla: string;
  color: ColorTurno;
  nombre: string;
  /** «Lun 7 dic» */
  fecha: string;
  /** «08:00–15:00» */
  horario: string;
}

/** Quién mira la solicitud: quien la recibe, quien la mandó o el jefe que la aprueba. */
export type RolSolicitud = 'recibida' | 'enviada' | 'aprobar';

const ICONO: Record<TipoSolicitud, ReactNode> = {
  permuta: <ArrowLeftRight aria-hidden="true" />,
  traspaso: <ArrowRight aria-hidden="true" />,
  fraccionamiento: <Split aria-hidden="true" />,
  horas: <Clock aria-hidden="true" />,
};

function estadoVisible(estado: EstadoSolicitud, rol: RolSolicitud, esperando?: string): { texto: string; tono: Tono } {
  switch (estado) {
    case 'pendiente_colega':
      if (rol === 'recibida') return { texto: 'Te toca responder', tono: 'accent' };
      return { texto: esperando ? `Esperando a ${esperando}` : 'Esperando respuesta', tono: 'neutral' };
    case 'pendiente_jefe':
      return rol === 'aprobar' ? { texto: 'Te toca aprobar', tono: 'accent' } : { texto: 'Por aprobar', tono: 'neutral' };
    case 'aprobada':
      return { texto: 'Aprobada', tono: 'success' };
    case 'rechazada':
      return { texto: 'Rechazada', tono: 'danger' };
    case 'cancelada':
      return { texto: 'Cancelada', tono: 'neutral' };
    case 'caducada':
      return { texto: 'Caducada', tono: 'neutral' };
  }
}

function Bloque({ etiqueta, turno }: { etiqueta: string; turno: TurnoRef }) {
  return (
    <div className={s.bloque}>
      <span className={s.bloqueEtiqueta}>{etiqueta}</span>
      <span className={s.bloqueTurno}>
        <EtiquetaTurno sigla={turno.sigla} color={turno.color} nombre={turno.nombre} />
        <span className={s.bloqueFecha}>{turno.fecha}</span>
      </span>
      <span className={cx(s.bloqueHorario, 'num')}>{turno.horario}</span>
    </div>
  );
}

export interface TarjetaSolicitudProps {
  tipo: TipoSolicitud;
  estado: EstadoSolicitud;
  rol: RolSolicitud;
  /** «Permuta con Bruno Sastre» */
  titulo: string;
  /** «Enviada hace 2 h · caduca el jueves 10 a las 08:00» */
  meta?: string;
  /** Turno que entrega quien mira (o el de la izquierda, para el jefe). */
  mio?: TurnoRef;
  /** Turno que recibe a cambio (o el de la derecha). */
  suyo?: TurnoRef;
  etiquetaMio?: string;
  etiquetaSuyo?: string;
  tramos?: Array<{ horario: string; persona: string }>;
  horas?: { antes: string; despues: string };
  mensaje?: string;
  esperando?: string;
  cargando?: 'aceptar' | 'rechazar' | 'cancelar';
  onAceptar?: () => void;
  onRechazar?: () => void;
  onCancelar?: () => void;
}

/** Tarjeta de solicitud (S03, S04, S13): qué se pide, en qué va y qué toca hacer. */
export function TarjetaSolicitud(p: TarjetaSolicitudProps) {
  const id = useId();
  const est = estadoVisible(p.estado, p.rol, p.esperando);
  const abierta = p.estado === 'pendiente_colega' || p.estado === 'pendiente_jefe';
  const decide = (p.rol === 'recibida' && p.estado === 'pendiente_colega') || (p.rol === 'aprobar' && p.estado === 'pendiente_jefe');
  return (
    <article className={cx(s.tarjeta, decide && s.decide)} aria-labelledby={id}>
      <div className={s.head}>
        <span className={s.icono}>{ICONO[p.tipo]}</span>
        <div className={s.titulos}>
          <h3 id={id} className={s.titulo}>
            <span className="sr-only">{NOMBRE_SOLICITUD[p.tipo]}: </span>
            {p.titulo}
          </h3>
          {p.meta ? <p className={s.meta}>{p.meta}</p> : null}
        </div>
        <Badge tone={est.tono}>{est.texto}</Badge>
      </div>

      {p.mio || p.suyo ? (
        <div className={s.intercambio}>
          {p.mio ? <Bloque etiqueta={p.etiquetaMio ?? 'Tu turno'} turno={p.mio} /> : null}
          {p.mio && p.suyo ? <ArrowLeftRight className={s.flecha} aria-hidden="true" /> : null}
          {p.suyo ? <Bloque etiqueta={p.etiquetaSuyo ?? 'Su turno'} turno={p.suyo} /> : null}
        </div>
      ) : null}

      {p.tramos?.length ? (
        <ul className={s.tramos} aria-label="Tramos propuestos">
          {p.tramos.map((t) => (
            <li key={t.horario} className={s.tramo}>
              <span className="num">{t.horario}</span>
              <span>{t.persona}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {p.horas ? (
        <p className={s.horas}>
          <span className="num">{p.horas.antes}</span>
          <ArrowRight aria-hidden="true" />
          <span className="sr-only"> pasa a </span>
          <strong className="num">{p.horas.despues}</strong>
        </p>
      ) : null}

      {p.mensaje ? <blockquote className={s.mensaje}>{p.mensaje}</blockquote> : null}

      {abierta ? (
        <div className={s.acciones}>
          {decide ? (
            <>
              <Button variant="secondary" onClick={p.onRechazar} loading={p.cargando === 'rechazar'}>
                Rechazar
              </Button>
              <Button variant="primary" onClick={p.onAceptar} loading={p.cargando === 'aceptar'}>
                {p.rol === 'aprobar' ? 'Aprobar' : 'Aceptar'}
              </Button>
            </>
          ) : p.rol === 'enviada' ? (
            <Button variant="ghost" onClick={p.onCancelar} loading={p.cargando === 'cancelar'}>
              Cancelar la solicitud
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
