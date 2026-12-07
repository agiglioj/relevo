import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import s from './AppBar.module.css';

/** Cabecera: el nombre de la app o de la pantalla, el contexto (unidad) y dos o tres acciones. */
export function AppBar({ title, subtitle, actions, className }: { title: string; subtitle?: string; actions?: ReactNode; className?: string }) {
  return (
    <header className={cx(s.appbar, className)}>
      <div className={s.brand}>
        <p className={s.title}>{title}</p>
        {subtitle ? <p className={s.subtitle}>{subtitle}</p> : null}
      </div>
      {actions ? <div className={s.actions}>{actions}</div> : null}
    </header>
  );
}

export interface TabItem {
  href: string;
  label: string;
  icon: ReactNode;
  current?: boolean;
  badge?: number;
}

/** Barra inferior del móvil: cinco destinos como máximo, con texto bajo cada ícono. */
export function TabBar({ items, label = 'Principal', className }: { items: TabItem[]; label?: string; className?: string }) {
  return (
    <nav aria-label={label} className={cx(s.tabbar, className)}>
      {items.map((it) => (
        <a key={it.href} href={it.href} className={s.tab} aria-current={it.current ? 'page' : undefined}>
          {it.icon}
          <span>{it.label}</span>
          {it.badge ? (
            <span className={s.tabBadge}>
              <span className="sr-only">, </span>
              {it.badge}
              <span className="sr-only">{it.badge === 1 ? ' pendiente' : ' pendientes'}</span>
            </span>
          ) : null}
        </a>
      ))}
    </nav>
  );
}
