'use client';

import type { ComponentProps, ReactNode } from 'react';
import { Tabs as RTabs } from 'radix-ui';
import { cx } from '@/lib/cx';
import s from './Tabs.module.css';

/** Pestañas: flechas para moverse entre ellas, Tab para entrar al contenido. */
export function TabsRoot({ className, ...props }: ComponentProps<typeof RTabs.Root>) {
  return <RTabs.Root className={cx(s.root, className)} {...props} />;
}

export function TabsList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <RTabs.List aria-label={label} className={s.list}>
      {children}
    </RTabs.List>
  );
}

export function TabsTrigger({ value, children, count }: { value: string; children: ReactNode; count?: number }) {
  return (
    <RTabs.Trigger value={value} className={s.trigger}>
      {children}
      {count ? (
        <span className={s.count}>
          <span className="sr-only">: </span>
          {count}
        </span>
      ) : null}
    </RTabs.Trigger>
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof RTabs.Content>) {
  return <RTabs.Content className={cx(s.content, className)} {...props} />;
}
