'use client';

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cx } from '@/lib/cx';
import s from './Button.module.css';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: la acción principal de la vista (una sola). secondary es la de serie. */
  variant?: Variant;
  size?: Size;
  /** Mientras carga, conserva la etiqueta y no acepta otro clic. */
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

/** Botón. Siempre un <button> real. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, icon, block = false, className, children, onClick, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(s.btn, s[variant], s[size], block && s.block, className)}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      data-loading={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      {...rest}
    >
      {loading ? <LoaderCircle className={s.spin} aria-hidden="true" /> : icon}
      {children ? <span className={s.label}>{children}</span> : null}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonProps, 'icon' | 'block' | 'loading'> {
  /** Nombre del botón para lectores de pantalla y para la ayuda al pasar el ratón. */
  label: string;
  /** Número pequeño sobre el ícono (pendientes, avisos sin leer). */
  badge?: number;
}

/** Botón de solo ícono, de 44 px por lado. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, badge, variant = 'ghost', size = 'md', className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cx(s.btn, s.iconOnly, s[variant], s[size], className)}
      {...rest}
    >
      {children}
      {badge ? (
        <span className={s.badge} aria-hidden="true">
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </button>
  );
});
