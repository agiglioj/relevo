'use client';

import { useId, useState } from 'react';
import { Ban, Clock, ThumbsUp, TriangleAlert } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Avatar, Badge } from './Badge';
import { TextField } from './Field';
import s from './Personas.module.css';

export interface PersonaFila {
  id: string;
  nombre: string;
  /** «Médico · UCI» */
  detalle?: string;
  /** «32 h esta semana» */
  meta?: string;
  recomendado?: boolean;
  /** Hora exacta en que se apuntó a un turno abierto: «Se apuntó a las 09:14:32». */
  interes?: string;
  /** Se puede elegir, pero rompe una regla relativa. */
  aviso?: string;
  /** No se puede elegir: rompe una regla absoluta o ya trabaja. */
  bloqueo?: string;
}

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es-ES');
}

/** Fila de persona elegible (S05, S14, S15). La fila entera es la etiqueta del control. */
export function FilaPersona({
  persona,
  name,
  type,
  checked,
  onChange,
}: {
  persona: PersonaFila;
  name: string;
  type: 'radio' | 'checkbox';
  checked: boolean;
  onChange: (marcado: boolean) => void;
}) {
  const id = useId();
  const bloqueada = Boolean(persona.bloqueo);
  return (
    <li>
      <label className={cx(s.fila, checked && s.sel, bloqueada && s.bloq)} htmlFor={id}>
        <input
          id={id}
          className={s.control}
          type={type}
          name={name}
          checked={checked}
          disabled={bloqueada}
          onChange={(e) => onChange(e.target.checked)}
        />
        <Avatar nombre={persona.nombre} className={s.avatar} />
        <span className={s.textos}>
          <span className={s.nombreFila}>
            <span className={s.nombre}>{persona.nombre}</span>
            {persona.recomendado ? (
              <Badge tone="success" icon={<ThumbsUp aria-hidden="true" />}>
                Recomendado
              </Badge>
            ) : null}
          </span>
          {persona.detalle ? <span className={s.detalle}>{persona.detalle}</span> : null}
          {persona.meta ? <span className={s.detalle}>{persona.meta}</span> : null}
          {persona.interes ? (
            <span className={s.linea}>
              <Clock aria-hidden="true" />
              {persona.interes}
            </span>
          ) : null}
          {persona.aviso ? (
            <span className={cx(s.linea, s.aviso)}>
              <TriangleAlert aria-hidden="true" />
              {persona.aviso}
            </span>
          ) : null}
          {persona.bloqueo ? (
            <span className={cx(s.linea, s.bloqueo)}>
              <Ban aria-hidden="true" />
              {persona.bloqueo}
            </span>
          ) : null}
        </span>
      </label>
    </li>
  );
}

/** Lista de personas con búsqueda (sin distinguir tildes ni mayúsculas) y elección simple o múltiple. */
export function ListaPersonas({
  titulo,
  personas,
  multiple = false,
  seleccion,
  onSeleccion,
  buscar = true,
  busquedaInicial = '',
}: {
  titulo: string;
  personas: PersonaFila[];
  multiple?: boolean;
  seleccion: string[];
  onSeleccion: (ids: string[]) => void;
  buscar?: boolean;
  busquedaInicial?: string;
}) {
  const [q, setQ] = useState(busquedaInicial);
  const name = useId();
  const visibles = personas.filter((p) => normalizar(p.nombre).includes(normalizar(q)));
  return (
    <fieldset className={s.lista}>
      <legend className={s.legend}>{titulo}</legend>
      {buscar ? (
        <TextField label="Buscar por nombre" type="search" value={q} onChange={(e) => setQ(e.target.value)} className={s.buscar} />
      ) : null}
      {visibles.length ? (
        <ul className={s.filas}>
          {visibles.map((p) => (
            <FilaPersona
              key={p.id}
              persona={p}
              name={name}
              type={multiple ? 'checkbox' : 'radio'}
              checked={seleccion.includes(p.id)}
              onChange={(marcado) => {
                if (!multiple) onSeleccion(marcado ? [p.id] : []);
                else onSeleccion(marcado ? [...seleccion, p.id] : seleccion.filter((x) => x !== p.id));
              }}
            />
          ))}
        </ul>
      ) : (
        <p className={s.sinResultados} role="status">
          Nadie se llama «{q}» en esta lista.
        </p>
      )}
    </fieldset>
  );
}
