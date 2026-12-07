import type { CSSProperties } from 'react';
import { Clock, Split, TriangleAlert, UserX } from 'lucide-react';
import type { ColorTurno } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import s from './EtiquetaTurno.module.css';

export interface EtiquetaTurnoProps {
  sigla: string;
  color: ColorTurno;
  /** Nombre completo, para lectores de pantalla («Guardia 24 h»). */
  nombre?: string;
  /** Turno sin persona: se dibuja con borde discontinuo. */
  abierto?: boolean;
  pendiente?: boolean;
  fraccionado?: boolean;
  /** Incumple una regla relativa (se forzó con motivo). */
  aviso?: boolean;
  /** Su titular tiene una ausencia aprobada en esas horas: hay que cambiarlo. */
  porCambiar?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Etiqueta de tipo de turno: la sigla sobre el color de su clave. La sigla siempre va escrita
 * y los estados llevan ícono, así que el color nunca es lo único que informa.
 */
export function EtiquetaTurno({ sigla, color, nombre, abierto, pendiente, fraccionado, aviso, porCambiar, size = 'md', className }: EtiquetaTurnoProps) {
  const estilo = {
    '--chip-bg': `var(--turno-${color}-bg)`,
    '--chip-fg': `var(--turno-${color}-texto)`,
  } as CSSProperties;
  const estados = [
    abierto && 'sin cubrir',
    pendiente && 'con un cambio pendiente',
    fraccionado && 'repartido por tramos',
    aviso && 'con aviso de regla',
    porCambiar && 'por cambiar',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <span className={cx(s.chip, s[size], abierto && s.abierto, className)} style={estilo}>
      <span aria-hidden="true">{sigla}</span>
      {pendiente ? <Clock aria-hidden="true" className={s.icono} /> : null}
      {fraccionado ? <Split aria-hidden="true" className={s.icono} /> : null}
      {aviso ? <TriangleAlert aria-hidden="true" className={cx(s.icono, s.aviso)} /> : null}
      {porCambiar ? <UserX aria-hidden="true" className={s.icono} /> : null}
      <span className="sr-only">
        {nombre ?? sigla}
        {estados ? `, ${estados}` : ''}
      </span>
    </span>
  );
}
