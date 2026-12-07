// El equipo y la ficha de horas (S16, S20): quién está en la unidad con sus horas del mes, el año de
// una persona mes a mes y los apuntes que el jefe hizo en su saldo.

import Link from 'next/link';
import { ChevronRight, Clock, NotebookPen } from 'lucide-react';
import { cx } from '@/lib/cx';
import { horas, horasCortas } from '@/lib/formato';
import { MESES } from '@/lib/planilla';
import { Avatar } from './Badge';
import { EmptyState } from './Banner';
import s from './Equipo.module.css';

export interface PersonaEquipoVista {
  id: string;
  nombre: string;
  /** «1.600 h al año» o «Sin jornada puesta» */
  jornada: string;
  asignadas: number;
  realizadas: number;
  jornadaMes: number;
  saldo: number | null;
}

/** Lista del equipo: cada persona con lo asignado y lo realizado del mes, y su saldo del año. */
export function ListaEquipo({ personas, mes, corte, href }: { personas: PersonaEquipoVista[]; mes: string; corte: string | null; href: (id: string) => string }) {
  if (!personas.length)
    return (
      <EmptyState icon={<Clock />} title="Aún no hay nadie en la unidad">
        Las personas aparecen cuando tienen contrato en la unidad.
      </EmptyState>
    );
  return (
    <ul className={s.equipo}>
      {personas.map((p) => (
        <li key={p.id}>
          <Link className={s.fila} href={href(p.id)}>
            <Avatar nombre={p.nombre} />
            <span className={s.textos}>
              <span className={s.nombre}>{p.nombre}</span>
              <span className={s.detalle}>{p.jornada}</span>
              <span className={s.cifrasFila}>
                <span>
                  Asignadas en {mes}: <strong className="num">{horas(p.asignadas)}</strong>
                </span>
                <span>
                  Realizadas: <strong className="num">{horas(p.realizadas)}</strong>
                </span>
                {p.jornadaMes ? (
                  <span>
                    Jornada: <strong className="num">{horas(p.jornadaMes)}</strong>
                  </span>
                ) : null}
              </span>
            </span>
            {p.saldo != null && p.jornadaMes ? (
              <span className={s.saldo}>
                <span className={s.saldoEtiqueta}>Saldo{corte ? ` a ${corte}` : ''}</span>
                <span className={cx('num', s.saldoValor, p.saldo < 0 && s.negativo)}>{horas(p.saldo, true)}</span>
              </span>
            ) : null}
            <ChevronRight aria-hidden="true" className={s.flecha} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export interface MesHorasVista {
  mes: number;
  asignadas: number;
  borrador: number;
  realizadas: number;
  jornada: number;
  apuntes: number;
  saldo: number | null;
  enCurso: boolean;
}

/** El año de una persona, mes a mes: asignadas y realizadas por separado, frente a la jornada. */
export function TablaHorasAnio({ anio, meses, saldo, corte }: { anio: number; meses: MesHorasVista[]; saldo: number | null; corte: string | null }) {
  const suma = (k: keyof Pick<MesHorasVista, 'asignadas' | 'realizadas' | 'jornada' | 'apuntes'>) => meses.reduce((a, m) => a + m[k], 0);
  const conJornada = meses.some((m) => m.jornada > 0);
  // Los meses sin nada (antes del contrato, o por delante y sin turnos) no se enseñan.
  const visibles = meses.filter((m) => m.enCurso || m.asignadas || m.borrador || m.realizadas || m.jornada || m.apuntes);
  return (
    <div className={s.tablaMarco}>
      <table className={s.tabla}>
        <caption className={s.caption}>Horas de {anio}, mes a mes, en horas y minutos</caption>
        <thead>
          <tr>
            <th scope="col">Mes</th>
            <th scope="col">Asignadas</th>
            <th scope="col">Realizadas</th>
            <th scope="col">Jornada</th>
            <th scope="col">Apuntes</th>
            <th scope="col">Saldo</th>
          </tr>
        </thead>
        <tbody>
          {visibles.map((m) => (
            <tr key={m.mes} className={cx(m.enCurso && s.enCurso)}>
              <th scope="row">
                <abbr title={MESES[m.mes - 1]}>{MESES[m.mes - 1].slice(0, 3)}</abbr>
                {m.enCurso ? <span className={s.oculto}> (en curso)</span> : null}
              </th>
              <td className="num">
                {m.asignadas ? horasCortas(m.asignadas) : '—'}
                {m.borrador ? <span className={s.borrador}>+{horasCortas(m.borrador)} borr.</span> : null}
              </td>
              <td className="num">{m.realizadas ? horasCortas(m.realizadas) : '—'}</td>
              <td className="num">{m.jornada ? horasCortas(m.jornada) : '—'}</td>
              <td className="num">{m.apuntes ? horasCortas(m.apuntes, true) : '—'}</td>
              <td className={cx('num', m.saldo != null && m.saldo < 0 && s.negativo)}>{m.saldo != null && conJornada ? horasCortas(m.saldo, true) : '—'}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="num">{horasCortas(suma('asignadas'))}</td>
            <td className="num">{horasCortas(suma('realizadas'))}</td>
            <td className="num">{conJornada ? horasCortas(suma('jornada')) : '—'}</td>
            <td className="num">{suma('apuntes') ? horasCortas(suma('apuntes'), true) : '—'}</td>
            <td className={cx('num', saldo != null && saldo < 0 && s.negativo)}>{saldo != null && conJornada ? horasCortas(saldo, true) : '—'}</td>
          </tr>
        </tfoot>
      </table>
      <p className={s.nota}>
        {conJornada
          ? `En horas y minutos. El saldo es lo realizado y lo apuntado menos la jornada que tocaba${corte ? `; el total, hasta ${corte}` : ''}.`
          : 'Sin jornada puesta, no hay saldo: se ven las horas, pero no hay con qué compararlas.'}
      </p>
    </div>
  );
}

export interface ApunteVista {
  id: string;
  /** «12 dic 2026» */
  fecha: string;
  tipo: string;
  concepto: string | null;
  autor: string | null;
  minutos: number;
}

/** Los apuntes del jefe en el saldo: ajustes, horas pagadas como extra y saldo de otro año. */
export function ListaApuntes({ apuntes }: { apuntes: ApunteVista[] }) {
  if (!apuntes.length)
    return (
      <EmptyState icon={<NotebookPen />} title="Sin apuntes este año">
        Aquí salen las horas que se suman o se restan a mano y las que se pagan como extra.
      </EmptyState>
    );
  return (
    <ul className={s.apuntes}>
      {apuntes.map((a) => (
        <li key={a.id} className={s.apunte}>
          <span className={s.textos}>
            <span className={s.nombre}>
              {a.tipo}
              {a.concepto ? `: ${a.concepto}` : ''}
            </span>
            <span className={s.detalle}>
              {a.fecha}
              {a.autor ? ` · apuntó ${a.autor}` : ''}
            </span>
          </span>
          <span className={cx('num', s.saldoValor, a.minutos < 0 && s.negativo)}>{horas(a.minutos, true)}</span>
        </li>
      ))}
    </ul>
  );
}
