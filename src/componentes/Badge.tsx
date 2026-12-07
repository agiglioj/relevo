import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { iniciales } from '@/lib/formato';
import s from './Badge.module.css';

export type Tono = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

/** Insignia de estado: texto corto, nunca solo color. */
export function Badge({ tone = 'neutral', icon, children, className }: { tone?: Tono; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <span className={cx(s.badge, s[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

/** Iniciales de una persona. Decorativo: el nombre siempre va escrito al lado. */
export function Avatar({ nombre, size = 'md', className }: { nombre: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span className={cx(s.avatar, s[size], className)} aria-hidden="true">
      {iniciales(nombre)}
    </span>
  );
}
