'use client';

import { useId, type CSSProperties } from 'react';
import { Clock } from 'lucide-react';
import type { ColorTurno } from '@/lib/turnos';
import { horas } from '@/lib/formato';
import { cx } from '@/lib/cx';
import { Badge } from './Badge';
import { EmptyState } from './Banner';
import { EtiquetaTurno } from './EtiquetaTurno';
import s from './SaldoHoras.module.css';

export interface SaldoHorasProps {
  /** «Horas de diciembre» */
  titulo: string;
  /** Minutos de los turnos asignados del mes, publicados o ya hechos, con el pase de guardia. */
  asignadas: number;
  /** Minutos que el libro de horas da por hechos: turnos que ya terminaron, pase y cambio de hora. */
  realizadas: number;
  /** Minutos de jornada del mes según el contrato (0 si no hay jornada puesta). */
  jornada: number;
  /** Minutos en borrador, sin publicar: solo los ve quien gestiona. */
  borrador?: number;
  /** Saldo del año hasta el corte: lo hecho y lo apuntado menos la jornada que tocaba. */
  acumulado?: number | null;
  /** Hasta cuándo va el saldo del año: «hoy» o «el 31 de diciembre». */
  corte?: string;
  cerrado?: boolean;
  /** Apuntes del libro de horas: saldo anterior, pago de horas, ajustes, cambio de hora. */
  movimientos?: Array<{ texto: string; minutos: number }>;
  porClase?: Array<{ clase: string; minutos: number }>;
  porTipo?: Array<{ sigla: string; color: ColorTurno; nombre: string; minutos: number }>;
}

/**
 * Informe de horas (S11, S20). Asignadas y realizadas van por separado: lo asignado es lo que hay
 * en el cuadrante; lo realizado, lo que ya pasó a hecho. La jornada del contrato es la referencia.
 */
export function SaldoHoras(p: SaldoHorasProps) {
  const id = useId();
  if (p.asignadas === 0 && p.realizadas === 0 && !p.borrador && !p.movimientos?.length && !p.jornada) {
    return (
      <section className={s.tarjeta} aria-labelledby={id}>
        <h3 id={id} className={s.titulo}>
          {p.titulo}
        </h3>
        <EmptyState icon={<Clock />} title="Aún no hay horas este mes">
          Las horas aparecen cuando te asignan turnos y cuentan como hechas cuando terminan.
        </EmptyState>
      </section>
    );
  }
  const tope = Math.max(1, p.jornada, p.asignadas, p.realizadas);
  const pct = (m: number) => `${Math.min(100, Math.round((m / tope) * 100))}%`;
  const frenteJornada = p.asignadas - p.jornada;
  const maxClase = Math.max(1, ...(p.porClase ?? []).map((c) => c.minutos));
  return (
    <section className={s.tarjeta} aria-labelledby={id}>
      <div className={s.head}>
        <h3 id={id} className={s.titulo}>
          {p.titulo}
        </h3>
        {p.cerrado ? <Badge tone="neutral">Mes cerrado</Badge> : null}
      </div>

      <dl className={s.cifras}>
        <div className={s.cifra}>
          <dt className={s.cifraEtiqueta}>Asignadas</dt>
          <dd className={cx(s.cifraValor, 'num')}>{horas(p.asignadas)}</dd>
          <dd className={s.cifraDetalle}>Con el pase de guardia</dd>
        </div>
        <div className={s.cifra}>
          <dt className={s.cifraEtiqueta}>Realizadas</dt>
          <dd className={cx(s.cifraValor, 'num')}>{horas(p.realizadas)}</dd>
          <dd className={s.cifraDetalle}>{p.cerrado ? 'En el mes' : 'Hasta hoy'}</dd>
        </div>
        <div className={s.cifra}>
          <dt className={s.cifraEtiqueta}>Jornada</dt>
          <dd className={cx(s.cifraValor, 'num')}>{p.jornada ? horas(p.jornada) : '—'}</dd>
          <dd className={s.cifraDetalle}>{p.jornada ? 'Del contrato' : 'Sin jornada puesta'}</dd>
        </div>
      </dl>

      <div className={s.barras} aria-hidden="true">
        <span className={s.barraAsignadas} style={{ width: pct(p.asignadas) } as CSSProperties} />
        <span className={s.barraRealizadas} style={{ width: pct(p.realizadas) } as CSSProperties} />
        {p.jornada ? <span className={s.marcaJornada} style={{ left: pct(p.jornada) } as CSSProperties} /> : null}
      </div>

      <ul className={s.lineas}>
        {p.jornada ? (
          <li>
            Asignadas frente a la jornada:{' '}
            <strong className={cx('num', frenteJornada < 0 && s.negativo)}>{horas(frenteJornada, true)}</strong>
          </li>
        ) : null}
        {p.borrador ? (
          <li>
            En borrador, sin publicar: <strong className="num">{horas(p.borrador)}</strong>
          </li>
        ) : null}
        {p.acumulado != null && p.jornada ? (
          <li>
            Saldo del año {p.corte ? `hasta ${p.corte}` : ''}:{' '}
            <strong className={cx('num', p.acumulado < 0 && s.negativo)}>{horas(p.acumulado, true)}</strong>
          </li>
        ) : null}
      </ul>

      {p.movimientos?.length ? (
        <dl className={s.movimientos}>
          {p.movimientos.map((m) => (
            <div key={m.texto} className={s.movimiento}>
              <dt>{m.texto}</dt>
              <dd className="num">{horas(m.minutos, true)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {p.porClase?.length ? (
        <div className={s.bloque}>
          <h4 className={s.subtitulo}>Por tipo de día</h4>
          <ul className={s.clases}>
            {p.porClase.map((c) => (
              <li key={c.clase} className={s.clase}>
                <span className={s.claseNombre}>{c.clase}</span>
                <span className={s.claseBarra} aria-hidden="true">
                  <span style={{ width: `${Math.round((c.minutos / maxClase) * 100)}%` }} />
                </span>
                <span className={cx(s.claseValor, 'num')}>{horas(c.minutos)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {p.porTipo?.length ? (
        <div className={s.bloque}>
          <h4 className={s.subtitulo}>Por tipo de turno</h4>
          <ul className={s.tipos}>
            {p.porTipo.map((t) => (
              <li key={t.sigla} className={s.tipo}>
                <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} size="sm" />
                <span className="num">{horas(t.minutos)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
