'use client';

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown, CircleAlert } from 'lucide-react';
import { cx } from '@/lib/cx';
import s from './Field.module.css';

interface Base {
  label: string;
  /** Ayuda corta bajo el campo. */
  hint?: string;
  /** Qué está mal y cómo arreglarlo. */
  error?: string;
  className?: string;
}

function useIds(id?: string, hint?: string, error?: string) {
  const auto = useId();
  const fid = id ?? auto;
  const hintId = hint ? `${fid}-ayuda` : undefined;
  const errorId = error ? `${fid}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return { fid, hintId, errorId, describedBy };
}

function Etiqueta({ htmlFor, label, required }: { htmlFor: string; label: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className={s.label}>
      {label}
      {required ? (
        <span className={s.req} aria-hidden="true">
          {' '}
          *
        </span>
      ) : null}
    </label>
  );
}

function Pie({ hint, error, hintId, errorId }: { hint?: string; error?: string; hintId?: string; errorId?: string }) {
  return (
    <>
      {hint ? (
        <p id={hintId} className={s.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className={s.error}>
          <CircleAlert aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </>
  );
}

/** Campo de una línea: texto, fecha, hora, correo o búsqueda. */
export function TextField({ label, hint, error, className, id, required, ...rest }: Base & InputHTMLAttributes<HTMLInputElement>) {
  const { fid, hintId, errorId, describedBy } = useIds(id, hint, error);
  return (
    <div className={cx(s.field, className)}>
      <Etiqueta htmlFor={fid} label={label} required={required} />
      <input
        id={fid}
        className={s.input}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
      <Pie hint={hint} error={error} hintId={hintId} errorId={errorId} />
    </div>
  );
}

/** Texto largo: mensajes y motivos. */
export function TextArea({ label, hint, error, className, id, required, rows = 3, ...rest }: Base & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { fid, hintId, errorId, describedBy } = useIds(id, hint, error);
  return (
    <div className={cx(s.field, className)}>
      <Etiqueta htmlFor={fid} label={label} required={required} />
      <textarea
        id={fid}
        rows={rows}
        className={cx(s.input, s.textarea)}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...rest}
      />
      <Pie hint={hint} error={error} hintId={hintId} errorId={errorId} />
    </div>
  );
}

/** Selector nativo: en el móvil abre el selector del sistema. */
export function SelectField({
  label,
  hint,
  error,
  className,
  id,
  required,
  children,
  ...rest
}: Base & SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  const { fid, hintId, errorId, describedBy } = useIds(id, hint, error);
  return (
    <div className={cx(s.field, className)}>
      <Etiqueta htmlFor={fid} label={label} required={required} />
      <div className={s.selectWrap}>
        <select
          id={fid}
          className={cx(s.input, s.select)}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown className={s.chev} aria-hidden="true" />
      </div>
      <Pie hint={hint} error={error} hintId={hintId} errorId={errorId} />
    </div>
  );
}
