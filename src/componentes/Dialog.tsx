'use client';

import type { ReactNode } from 'react';
import { Dialog as RDialog } from 'radix-ui';
import { X } from 'lucide-react';
import { cx } from '@/lib/cx';
import { IconButton } from './Button';
import s from './Dialog.module.css';

export interface DialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  trigger?: ReactNode;
  /** dialog: ventana centrada. sheet: hoja que sube desde abajo en el móvil y se centra en pantallas grandes. */
  kind?: 'dialog' | 'sheet';
  /** Solo para la página de piezas: dibuja la ventana dentro de este contenedor, sin bloquear la página. */
  container?: HTMLElement | null;
}

/** Ventana modal: atrapa el foco, Esc la cierra y devuelve el foco a quien la abrió. */
export function Dialog({ open, onOpenChange, title, description, children, footer, trigger, kind = 'dialog', container }: DialogProps) {
  const contenida = Boolean(container);
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange} modal={!contenida}>
      {trigger ? <RDialog.Trigger asChild>{trigger}</RDialog.Trigger> : null}
      <RDialog.Portal container={container ?? undefined}>
        {!contenida ? <RDialog.Overlay className={s.overlay} /> : null}
        <RDialog.Content
          className={cx(kind === 'sheet' ? s.sheet : s.dialog, contenida && s.contained)}
          onOpenAutoFocus={contenida ? (e) => e.preventDefault() : undefined}
          onInteractOutside={contenida ? (e) => e.preventDefault() : undefined}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          {kind === 'sheet' ? <div className={s.grabber} aria-hidden="true" /> : null}
          <RDialog.Title className={s.title}>{title}</RDialog.Title>
          {description ? <RDialog.Description className={s.desc}>{description}</RDialog.Description> : null}
          {children ? <div className={s.body}>{children}</div> : null}
          {footer ? <div className={s.footer}>{footer}</div> : null}
          <RDialog.Close asChild>
            <IconButton label="Cerrar" className={s.close}>
              <X aria-hidden="true" />
            </IconButton>
          </RDialog.Close>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/** Lista de acciones de una hoja: una por fila, con su explicación corta. */
export function ActionList({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ul className={s.actions} aria-label={label}>
      {children}
    </ul>
  );
}

export function ActionItem({
  icon,
  label,
  hint,
  tone,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  tone?: 'danger';
  onSelect?: () => void;
}) {
  return (
    <li>
      <button type="button" className={s.action} data-tone={tone} onClick={onSelect}>
        {icon}
        <span className={s.actionText}>
          <span className={s.actionLabel}>{label}</span>
          {hint ? <span className={s.actionHint}>{hint}</span> : null}
        </span>
      </button>
    </li>
  );
}
