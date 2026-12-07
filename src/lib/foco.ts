'use client';

import { useEffect, useRef } from 'react';

/**
 * Tras un envío con errores, lleva el foco al primer campo marcado como inválido: el lector de
 * pantalla lee entonces su etiqueta y su mensaje de error. `fallos` sube en cada envío fallido.
 */
export function useFocoEnError(fallos: number) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!fallos) return;
    ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [fallos]);
  return ref;
}
