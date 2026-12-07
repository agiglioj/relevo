'use client';

// El mes de quien mira (S01): la rejilla de MesTurnos y, debajo, lo del día elegido.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { EtiquetaTurno } from '@/componentes/EtiquetaTurno';
import { MesTurnos, type DiaMes } from '@/componentes/Calendario';
import type { ColorTurno } from '@/lib/turnos';
import s from '../app.module.css';

export interface DiaMio {
  fecha: string;
  dia: number;
  etiqueta: string;
  fuera: boolean;
  hoy: boolean;
  festivo: boolean;
  nombreFestivo?: string;
  turnos: Array<{
    sigla: string;
    color: ColorTurno;
    nombre: string;
    pendiente: boolean;
    inicio: string;
    fin: string;
    diaSiguiente: boolean;
    borrador: boolean;
    /** Lo de varios días de la agenda: «desde las 09:00», «todo el día», «hasta las 18:00». */
    texto?: string;
  }>;
}

export function MiMes({ titulo, semanas, hoy, anterior, siguiente }: { titulo: string; semanas: DiaMio[][]; hoy: string; anterior: string; siguiente: string }) {
  const router = useRouter();
  const todos = semanas.flat();
  const [elegido, setElegido] = useState(() => todos.find((d) => d.fecha === hoy && !d.fuera)?.fecha ?? todos.find((d) => !d.fuera)?.fecha ?? '');
  const dia = todos.find((d) => d.fecha === elegido);
  const vista: DiaMes[][] = semanas.map((sem) =>
    sem.map((d) => ({
      dia: d.dia,
      etiqueta: d.etiqueta,
      fuera: d.fuera,
      hoy: d.hoy,
      festivo: d.festivo,
      seleccionado: d.fecha === elegido,
      turnos: d.turnos.map((t) => ({ sigla: t.sigla, color: t.color, nombre: t.nombre, pendiente: t.pendiente })),
    })),
  );
  return (
    <>
      <MesTurnos
        titulo={titulo}
        semanas={vista}
        onAnterior={() => router.push(anterior)}
        onSiguiente={() => router.push(siguiente)}
        onElegir={(d) => {
          const f = todos.find((x) => x.etiqueta === d.etiqueta);
          if (f) setElegido(f.fecha);
        }}
      />
      {dia ? (
        <section className={s.tarjeta} aria-live="polite" aria-label={`Lo del ${dia.etiqueta}`}>
          <p className={s.texto}>
            <strong>{dia.etiqueta.charAt(0).toLocaleUpperCase('es-ES') + dia.etiqueta.slice(1)}</strong>
            {dia.nombreFestivo ? ` · ${dia.nombreFestivo}` : ''}
          </p>
          {dia.turnos.length ? (
            <ul className={s.lista}>
              {dia.turnos.map((t, i) => (
                <li key={i} className={s.acciones}>
                  <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} pendiente={t.pendiente} />
                  <span className="num">
                    {t.texto ?? (
                      <>
                        {t.inicio}–{t.fin}
                        {t.diaSiguiente ? ' (día siguiente)' : ''}
                      </>
                    )}
                  </span>
                  {t.borrador ? <span className={s.suave}>Borrador, sin publicar</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.suave}>Libre.</p>
          )}
        </section>
      ) : null}
    </>
  );
}
