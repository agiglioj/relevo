'use client';

import { usePathname } from 'next/navigation';
import { ArrowLeftRight, Bell, CalendarCheck, CalendarDays, Menu } from 'lucide-react';
import { TabBar } from '@/componentes/AppBar';

/** La barra de abajo: mi horario, el cuadrante, los cambios, los avisos y lo demás. */
export function Navegacion({ cambios, avisos }: { cambios: number; avisos: number }) {
  const ruta = usePathname();
  const en = (p: string) => ruta === p || ruta.startsWith(`${p}/`);
  return (
    <TabBar
      className="no-imprimir"
      items={[
        { href: '/mi-horario', label: 'Mi horario', icon: <CalendarCheck aria-hidden="true" />, current: en('/mi-horario') },
        { href: '/cuadrante', label: 'Cuadrante', icon: <CalendarDays aria-hidden="true" />, current: en('/cuadrante') },
        { href: '/solicitudes', label: 'Cambios', icon: <ArrowLeftRight aria-hidden="true" />, current: en('/solicitudes'), badge: cambios || undefined },
        { href: '/avisos', label: 'Avisos', icon: <Bell aria-hidden="true" />, current: en('/avisos'), badge: avisos || undefined },
        { href: '/mas', label: 'Más', icon: <Menu aria-hidden="true" />, current: en('/mas') || en('/calendario') || en('/festivos') || en('/equipo') || en('/ausencias') || en('/ofertas') || en('/reglas') || en('/secuencias') || en('/guardias') || en('/cuenta') },
      ]}
    />
  );
}
