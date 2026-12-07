'use client';

import { DropdownMenu } from 'radix-ui';
import { Building2, Check, ChevronDown } from 'lucide-react';
import { cx } from '@/lib/cx';
import s from './SelectorServicio.module.css';

export interface Servicio {
  id: string;
  nombre: string;
}

/** Texto del botón: «UCI», «UCI y 2 más» o «Todos los servicios». */
export function textoSeleccion(servicios: Servicio[], seleccion: string[]): string {
  if (!seleccion.length) return 'Elige un servicio';
  if (seleccion.length === servicios.length) return 'Todos los servicios';
  const primero = servicios.find((x) => x.id === seleccion[0])?.nombre ?? '';
  return seleccion.length === 1 ? primero : `${primero} y ${seleccion.length - 1} más`;
}

function Casilla({ marcada }: { marcada: boolean }) {
  return (
    <span className={cx(s.casilla, marcada && s.casillaOn)} aria-hidden="true">
      {marcada ? <Check /> : null}
    </span>
  );
}

/** Selector de servicio o sede (S02, S12, S17): uno, varios o todos. El menú no se cierra al marcar. */
export function SelectorServicio({
  servicios,
  seleccion,
  onChange,
  label = 'Servicios',
}: {
  servicios: Servicio[];
  seleccion: string[];
  onChange: (ids: string[]) => void;
  label?: string;
}) {
  const texto = textoSeleccion(servicios, seleccion);
  const todos = seleccion.length === servicios.length;
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <button type="button" className={s.trigger} aria-label={`${label}: ${texto}`}>
          <Building2 aria-hidden="true" />
          <span className={s.valor}>{texto}</span>
          <ChevronDown aria-hidden="true" className={s.chev} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={s.menu} sideOffset={6} align="start">
          <DropdownMenu.CheckboxItem
            className={s.item}
            checked={todos}
            onCheckedChange={(v) => onChange(v ? servicios.map((x) => x.id) : [])}
            onSelect={(e) => e.preventDefault()}
          >
            <Casilla marcada={todos} />
            Todos los servicios
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.Separator className={s.separador} />
          {servicios.map((sv) => {
            const marcado = seleccion.includes(sv.id);
            return (
              <DropdownMenu.CheckboxItem
                key={sv.id}
                className={s.item}
                checked={marcado}
                onCheckedChange={(v) => onChange(v ? [...seleccion, sv.id] : seleccion.filter((x) => x !== sv.id))}
                onSelect={(e) => e.preventDefault()}
              >
                <Casilla marcada={marcado} />
                {sv.nombre}
              </DropdownMenu.CheckboxItem>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Solo para la página de piezas: el menú abierto, dibujado en su sitio y sin comportamiento. */
export function MenuServiciosVista({ servicios, seleccion }: { servicios: Servicio[]; seleccion: string[] }) {
  const todos = seleccion.length === servicios.length;
  return (
    <div className={cx(s.menu, s.vista)} aria-hidden="true">
      <div className={s.item}>
        <Casilla marcada={todos} />
        Todos los servicios
      </div>
      <div className={s.separador} />
      {servicios.map((sv) => (
        <div key={sv.id} className={cx(s.item, sv.id === seleccion[0] && s.itemFoco)}>
          <Casilla marcada={seleccion.includes(sv.id)} />
          {sv.nombre}
        </div>
      ))}
    </div>
  );
}
