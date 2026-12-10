'use client';

import { useId, type ReactNode } from 'react';
import { Checkbox as RCheckbox, Switch as RSwitch, ToggleGroup } from 'radix-ui';
import { Check, Minus, Plus } from 'lucide-react';
import { cx } from '@/lib/cx';
import s from './Controls.module.css';

interface Comunes {
  label: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/** Casilla con su etiqueta; la etiqueta entera se puede tocar. */
export function Checkbox({
  label,
  description,
  disabled,
  id,
  className,
  checked,
  defaultChecked,
  onCheckedChange,
}: Comunes & { checked?: boolean; defaultChecked?: boolean; onCheckedChange?: (v: boolean) => void }) {
  const auto = useId();
  const cid = id ?? auto;
  return (
    <div className={cx(s.row, className)}>
      <RCheckbox.Root
        id={cid}
        className={s.checkbox}
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={(v) => onCheckedChange?.(v === true)}
        disabled={disabled}
        aria-describedby={description ? `${cid}-d` : undefined}
      >
        <RCheckbox.Indicator className={s.indicator}>
          <Check aria-hidden="true" />
        </RCheckbox.Indicator>
      </RCheckbox.Root>
      <div className={s.texts}>
        <label htmlFor={cid} className={cx(s.label, disabled && s.off)}>
          {label}
        </label>
        {description ? (
          <p id={`${cid}-d`} className={s.desc}>
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Interruptor para ajustes que se aplican al momento. */
export function Switch({
  label,
  description,
  disabled,
  id,
  className,
  checked,
  defaultChecked,
  onCheckedChange,
}: Comunes & { checked?: boolean; defaultChecked?: boolean; onCheckedChange?: (v: boolean) => void }) {
  const auto = useId();
  const sid = id ?? auto;
  return (
    <div className={cx(s.row, s.switchRow, className)}>
      <div className={s.texts}>
        <label htmlFor={sid} className={cx(s.label, disabled && s.off)}>
          {label}
        </label>
        {description ? (
          <p id={`${sid}-d`} className={s.desc}>
            {description}
          </p>
        ) : null}
      </div>
      <RSwitch.Root
        id={sid}
        className={s.switch}
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={description ? `${sid}-d` : undefined}
      >
        <RSwitch.Thumb className={s.thumb} />
      </RSwitch.Root>
    </div>
  );
}

export interface Segmento {
  value: string;
  label: string;
  icon?: ReactNode;
}

/** Control segmentado: elige una entre pocas opciones (semana o mes; claro, oscuro o sistema). */
export function SegmentedControl({
  label,
  items,
  value,
  onValueChange,
  className,
}: {
  label: string;
  items: Segmento[];
  value: string;
  onValueChange: (v: string) => void;
  className?: string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label={label}
      className={cx(s.segmented, className)}
      value={value}
      onValueChange={(v) => v && onValueChange(v)}
    >
      {items.map((it) => (
        <ToggleGroup.Item key={it.value} value={it.value} className={s.segment}>
          {it.icon}
          {it.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

/**
 * Contador para números pequeños, como las personas de un turno: botones de menos y más de
 * 44 px y el número, que también se escribe. El nombre del grupo dice de qué es el número.
 */
export function Contador({
  label,
  value,
  onChange,
  min = 0,
  max = 20,
  disabled,
  className,
  que = { una: 'Una persona', varias: 'personas' },
}: {
  /** «Guardia 24 h, lunes a viernes» */
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  className?: string;
  /** Qué se cuenta, para los botones y el número: personas, si no se dice otra cosa. */
  que?: { una: string; varias: string };
}) {
  const fijar = (v: number) => onChange(Math.min(max, Math.max(min, v)));
  return (
    <div className={cx(s.contador, disabled && s.contadorOff, className)} role="group" aria-label={label}>
      <button type="button" className={s.contBtn} aria-label={`${que.una} menos`} disabled={disabled || value <= min} onClick={() => fijar(value - 1)}>
        <Minus aria-hidden="true" />
      </button>
      <input
        className={s.contNum}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        aria-label={`${label}: ${que.varias}`}
        onChange={(e) => {
          const v = Number.parseInt(e.target.value, 10);
          fijar(Number.isNaN(v) ? min : v);
        }}
      />
      <button type="button" className={s.contBtn} aria-label={`${que.una} más`} disabled={disabled || value >= max} onClick={() => fijar(value + 1)}>
        <Plus aria-hidden="true" />
      </button>
    </div>
  );
}
