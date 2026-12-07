import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, WifiOff } from 'lucide-react';
import { cx } from '@/lib/cx';
import s from './Banner.module.css';

type Tono = 'info' | 'success' | 'warning' | 'danger';

const ICONO: Record<Tono, ReactNode> = {
  info: <Info aria-hidden="true" />,
  success: <CircleCheck aria-hidden="true" />,
  warning: <TriangleAlert aria-hidden="true" />,
  danger: <CircleAlert aria-hidden="true" />,
};

/**
 * Aviso dentro de la página. live anuncia el texto al lector de pantalla cuando aparece
 * después de una acción; un aviso que ya está al cargar no lo necesita.
 */
export function Banner({
  tone = 'info',
  title,
  children,
  actions,
  live = false,
  className,
}: {
  tone?: Tono;
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
  live?: boolean;
  className?: string;
}) {
  const role = live ? (tone === 'danger' ? 'alert' : 'status') : undefined;
  return (
    <div className={cx(s.banner, s[tone], className)} role={role}>
      {ICONO[tone]}
      <div className={s.body}>
        {title ? <p className={s.title}>{title}</p> : null}
        {children ? <div className={s.text}>{children}</div> : null}
        {actions ? <div className={s.actions}>{actions}</div> : null}
      </div>
    </div>
  );
}

/** Estado vacío: una invitación, no una disculpa. */
export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={s.empty}>
      <div className={s.emptyIcon} aria-hidden="true">
        {icon}
      </div>
      <p className={s.emptyTitle}>{title}</p>
      {children ? <p className={s.emptyText}>{children}</p> : null}
      {action ? <div className={s.emptyAction}>{action}</div> : null}
    </div>
  );
}

/** Franja de sin conexión: dice qué se está viendo, sin prometer lo que la app no hace. */
export function OfflineBanner({ children }: { children: ReactNode }) {
  return (
    <div className={s.offline} role="status">
      <WifiOff aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}
