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
  /** Minutos de los turnos que ya terminaron (pasaron a hechos). */
  hechas: number;
  /** Minutos de jornada del mes según el contrato. */
  previstas: number;
  /** Minutos de los turnos asignados que aún no han pasado: no cuentan hasta que terminan. */
  programadas?: number;
  cerrado?: boolean;
  /** Apuntes del libro de horas: saldo anterior, pago de horas, ajustes, cambio de hora. */
  movimientos?: Array<{ texto: string; minutos: number }>;
  porClase?: Array<{ clase: string; minutos: number }>;
  porTipo?: Array<{ sigla: string; color: ColorTurno; nombre: string; minutos: number }>;
}

/**
 * Informe de horas (S11, S20). Las horas cuentan cuando el turno termina: mientras el mes está en
 * curso se ven las hechas hasta hoy y las programadas por delante; el saldo del mes, al cerrarlo.
 */
export function SaldoHoras(p: SaldoHorasProps) {
  const id = useId();
  if (p.hechas === 0 && !p.programadas && !p.movimientos?.length) {
    return (
      <section className={s.tarjeta} aria-labelledby={id}>
        <h3 id={id} className={s.titulo}>
          {p.titulo}
        </h3>
        <EmptyState icon={<Clock />} title="Aún no hay horas este mes">
          Las horas aparecen cuando un turno termina y pasa a hecho.
        </EmptyState>
      </section>
    );
  }
  const saldoMes = p.hechas - p.previstas;
  const acumulado = saldoMes + (p.movimientos ?? []).reduce((a, m) => a + m.minutos, 0);
  const avance = Math.min(100, Math.round((p.hechas / Math.max(1, p.previstas)) * 100));
  const maxClase = Math.max(1, ...(p.porClase ?? []).map((c) => c.minutos));
  return (
    <section className={s.tarjeta} aria-labelledby={id}>
      <div className={s.head}>
        <h3 id={id} className={s.titulo}>
          {p.titulo}
        </h3>
        {p.cerrado ? <Badge tone="neutral">Mes cerrado</Badge> : null}
      </div>

      {p.cerrado ? (
        <div className={s.cifra}>
          <span className={s.cifraEtiqueta}>Saldo del mes</span>
          <span className={cx(s.cifraValor, 'num', saldoMes < 0 && s.negativo)}>{horas(saldoMes, true)}</span>
          <span className={s.cifraDetalle}>
            <span className="num">{horas(p.hechas)}</span> hechas de <span className="num">{horas(p.previstas)}</span> de jornada
          </span>
        </div>
      ) : (
        <div className={s.cifra}>
          <span className={s.cifraEtiqueta}>Hechas hasta hoy</span>
          <span className={cx(s.cifraValor, 'num')}>{horas(p.hechas)}</span>
          <span className={s.cifraDetalle}>
            {p.previstas > 0 ? (
              <>
                de <span className="num">{horas(p.previstas)}</span> de jornada del mes
              </>
            ) : (
              'Tu jornada de referencia aún no está puesta'
            )}
          </span>
        </div>
      )}
      {p.previstas > 0 ? (
        <div className={s.barra} aria-hidden="true">
          <span className={s.relleno} style={{ width: `${avance}%` } as CSSProperties} />
        </div>
      ) : null}
      {!p.cerrado && p.programadas ? (
        <p className={s.programadas}>
          Programadas por delante: <strong className="num">{horas(p.programadas)}</strong>. Cuentan cuando pasan.
        </p>
      ) : null}

      {p.movimientos?.length ? (
        <dl className={s.movimientos}>
          {p.movimientos.map((m) => (
            <div key={m.texto} className={s.movimiento}>
              <dt>{m.texto}</dt>
              <dd className="num">{horas(m.minutos, true)}</dd>
            </div>
          ))}
          {p.cerrado ? (
            <div className={cx(s.movimiento, s.total)}>
              <dt>Saldo acumulado</dt>
              <dd className="num">{horas(acumulado, true)}</dd>
            </div>
          ) : null}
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
