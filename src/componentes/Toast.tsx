'use client';

import type { ReactNode } from 'react';
import { Toast as RToast } from 'radix-ui';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Button } from './Button';
import s from './Toast.module.css';

type Tono = 'success' | 'danger' | 'info';

const ICONO: Record<Tono, ReactNode> = {
  success: <CircleCheck aria-hidden="true" />,
  danger: <CircleAlert aria-hidden="true" />,
  info: <Info aria-hidden="true" />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <RToast.Provider swipeDirection="down" label="Avisos" duration={5000}>
      {children}
    </RToast.Provider>
  );
}

/** Dónde aparecen: abajo al centro en el móvil (sobre la barra inferior), abajo a la izquierda en pantallas grandes. */
export function ToastViewport({ contained = false }: { contained?: boolean }) {
  return <RToast.Viewport className={cx(s.viewport, contained && s.contained)} />;
}

/** Confirmación breve tras una acción. Los errores se quedan hasta que se cierran. */
export function Toast({
  tone = 'success',
  title,
  description,
  action,
  open,
  onOpenChange,
  duration,
}: {
  tone?: Tono;
  title: string;
  description?: string;
  action?: { label: string; altText: string; onClick: () => void };
  open?: boolean;
  onOpenChange?: (v: boolean) => void;
  duration?: number;
}) {
  return (
    <RToast.Root
      className={cx(s.toast, s[tone])}
      open={open}
      onOpenChange={onOpenChange}
      duration={tone === 'danger' ? Infinity : duration}
      type={tone === 'danger' ? 'foreground' : 'background'}
    >
      {ICONO[tone]}
      <div className={s.texts}>
        <RToast.Title className={s.title}>{title}</RToast.Title>
        {description ? <RToast.Description className={s.desc}>{description}</RToast.Description> : null}
        {action ? (
          <RToast.Action altText={action.altText} asChild>
            <Button size="sm" variant="ghost" onClick={action.onClick} className={s.action}>
              {action.label}
            </Button>
          </RToast.Action>
        ) : null}
      </div>
      <RToast.Close className={s.close} aria-label="Cerrar">
        <X aria-hidden="true" />
      </RToast.Close>
    </RToast.Root>
  );
}
