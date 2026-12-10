'use client';

import { Fragment, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Clock, TriangleAlert, UserX } from 'lucide-react';
import { NOMBRE_AUSENCIA, type TipoAusencia, type TurnoVista } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import { Badge } from './Badge';
import { IconButton } from './Button';
import { EtiquetaTurno } from './EtiquetaTurno';
import s from './Calendario.module.css';

export interface DiaSemana {
  /** «Lun» */
  diaSemana: string;
  dia: number;
  /** «Lunes 7 de diciembre», para lectores de pantalla. */
  fechaLarga: string;
  hoy?: boolean;
  festivo?: boolean;
  turnos?: TurnoVista[];
  libre?: 'libre' | 'saliente';
  ausencia?: TipoAusencia;
}

function describirTurno(t: TurnoVista): string {
  return [
    `${t.nombre} de ${t.inicio} a ${t.fin}${t.diaSiguiente ? ' del día siguiente' : ''}`,
    t.pendiente ? 'con un cambio pendiente' : '',
    t.aviso ? 'con aviso de regla' : '',
    t.porCambiar ? 'por cambiar' : '',
  ]
    .filter(Boolean)
    .join(', ');
}

function describirDia(d: DiaSemana): string {
  const partes: string[] = [];
  if (d.ausencia) partes.push(NOMBRE_AUSENCIA[d.ausencia]);
  if (d.turnos?.length) partes.push(...d.turnos.map(describirTurno));
  if (!partes.length) partes.push(d.libre === 'saliente' ? 'saliente de guardia' : 'libre');
  return `${d.fechaLarga}${d.hoy ? ', hoy' : ''}${d.festivo ? ', festivo' : ''}: ${partes.join('; ')}`;
}

/** Fila de un día en la vista de semana (S01). Toda la fila se toca para abrir el día. */
export function FilaDia({ dia, href = '#' }: { dia: DiaSemana; href?: string }) {
  return (
    <li>
      <a href={href} className={cx(s.fila, dia.hoy && s.hoy)} aria-label={describirDia(dia)}>
        <span className={s.fecha} aria-hidden="true">
          <span className={s.dsem}>{dia.diaSemana}</span>
          <span className={cx(s.dnum, 'num')}>{dia.dia}</span>
        </span>
        <span className={s.contenido} aria-hidden="true">
          {dia.turnos?.length ? (
            dia.turnos.map((t) => (
              <span className={s.turno} key={`${t.sigla}-${t.inicio}`}>
                <EtiquetaTurno sigla={t.sigla} color={t.color} pendiente={t.pendiente} aviso={t.aviso} abierto={t.abierto} porCambiar={t.porCambiar} />
                <span className={cx(s.horas, 'num')}>
                  {t.inicio}–{t.fin}
                  {t.diaSiguiente ? <sup className={s.mas}>+1</sup> : null}
                </span>
                <span className={s.nombreTurno}>{t.nombre}</span>
              </span>
            ))
          ) : dia.ausencia ? (
            <Badge tone="neutral">{NOMBRE_AUSENCIA[dia.ausencia]}</Badge>
          ) : (
            <span className={s.libre}>{dia.libre === 'saliente' ? 'Saliente de guardia' : 'Libre'}</span>
          )}
          {dia.hoy || dia.festivo || (dia.ausencia && dia.turnos?.length) ? (
            <span className={s.marcas}>
              {dia.hoy ? <Badge tone="accent">Hoy</Badge> : null}
              {dia.festivo ? <Badge tone="neutral">Festivo</Badge> : null}
              {dia.ausencia && dia.turnos?.length ? <Badge tone="neutral">{NOMBRE_AUSENCIA[dia.ausencia]}</Badge> : null}
            </span>
          ) : null}
        </span>
        <ChevronRight className={s.chev} aria-hidden="true" />
      </a>
    </li>
  );
}

/**
 * Vista de semana: lista de días y, al pie, las horas. Hechas son las de los turnos que ya
 * terminaron; programadas, todas las de la semana. Un turno por cambiar no entra en ninguna.
 */
export function SemanaTurnos({
  titulo,
  dias,
  horas,
  onAnterior,
  onSiguiente,
}: {
  titulo: string;
  dias: DiaSemana[];
  /** «7 h» y «45 h» */
  horas?: { hechas: string; programadas: string };
  onAnterior?: () => void;
  onSiguiente?: () => void;
}) {
  return (
    <section className={s.semana} aria-label={titulo}>
      <div className={s.cabecera}>
        <IconButton label="Semana anterior" onClick={onAnterior}>
          <ChevronLeft aria-hidden="true" />
        </IconButton>
        <h3 className={s.titulo}>{titulo}</h3>
        <IconButton label="Semana siguiente" onClick={onSiguiente}>
          <ChevronRight aria-hidden="true" />
        </IconButton>
      </div>
      <ul className={s.lista}>
        {dias.map((d) => (
          <FilaDia key={d.dia} dia={d} />
        ))}
      </ul>
      {horas ? (
        <p className={s.total}>
          <span>
            Hechas <strong className="num">{horas.hechas}</strong>
          </span>
          <span>
            Programadas <strong className="num">{horas.programadas}</strong>
          </span>
        </p>
      ) : null}
    </section>
  );
}

export interface DiaMes {
  dia: number;
  /** «martes 8 de diciembre» */
  etiqueta: string;
  fuera?: boolean;
  hoy?: boolean;
  festivo?: boolean;
  seleccionado?: boolean;
  turnos?: Pick<TurnoVista, 'sigla' | 'color' | 'nombre' | 'pendiente' | 'aviso' | 'porCambiar'>[];
  ausencia?: TipoAusencia;
}

const CABECERA_MES: Array<[string, string]> = [
  ['L', 'lunes'],
  ['M', 'martes'],
  ['X', 'miércoles'],
  ['J', 'jueves'],
  ['V', 'viernes'],
  ['S', 'sábado'],
  ['D', 'domingo'],
];

const AUSENCIA_CORTA: Record<TipoAusencia, string> = {
  vacaciones: 'Vac',
  permiso: 'Perm',
  curso_congreso: 'Curso',
  otro: 'Otro',
  no_disponible: 'N/D',
  reduccion: 'RJ',
};

function describirCelda(d: DiaMes): string {
  const partes = [d.etiqueta];
  if (d.hoy) partes.push('hoy');
  if (d.festivo) partes.push('festivo');
  if (d.ausencia) partes.push(NOMBRE_AUSENCIA[d.ausencia]);
  if (d.turnos?.length) {
    partes.push(
      d.turnos
        .map(
          (t) =>
            t.nombre +
            (t.pendiente ? ', con un cambio pendiente' : '') +
            (t.aviso ? ', con aviso de regla' : '') +
            (t.porCambiar ? ', por cambiar' : ''),
        )
        .join(' y '),
    );
  } else if (!d.ausencia && !d.fuera) partes.push('libre');
  return partes.join(', ');
}

/** Vista de mes: una tabla de siete columnas; cada día es un botón. */
export function MesTurnos({
  titulo,
  semanas,
  onAnterior,
  onSiguiente,
  onElegir,
}: {
  titulo: string;
  semanas: DiaMes[][];
  onAnterior?: () => void;
  onSiguiente?: () => void;
  onElegir?: (d: DiaMes) => void;
}) {
  return (
    <section className={s.mesWrap} aria-label={titulo}>
      <div className={s.cabecera}>
        <IconButton label="Mes anterior" onClick={onAnterior}>
          <ChevronLeft aria-hidden="true" />
        </IconButton>
        <h3 className={s.titulo}>{titulo}</h3>
        <IconButton label="Mes siguiente" onClick={onSiguiente}>
          <ChevronRight aria-hidden="true" />
        </IconButton>
      </div>
      <table className={s.mes}>
        <thead>
          <tr>
            {CABECERA_MES.map(([corta, larga]) => (
              <th scope="col" key={larga}>
                <abbr title={larga}>{corta}</abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanas.map((semana, i) => (
            <tr key={i}>
              {semana.map((d) => (
                <td key={`${d.etiqueta}`}>
                  <button
                    type="button"
                    className={cx(s.celda, d.fuera && s.fuera, d.hoy && s.celdaHoy, d.seleccionado && s.sel)}
                    aria-label={describirCelda(d)}
                    aria-pressed={d.seleccionado ? true : undefined}
                    onClick={() => onElegir?.(d)}
                  >
                    <span className={cx(s.numero, d.festivo && s.festivoNum, 'num')} aria-hidden="true">
                      {d.dia}
                    </span>
                    <span className={s.contenidoCelda} aria-hidden="true">
                      {d.turnos?.slice(0, 2).map((t) => (
                        <EtiquetaTurno key={t.sigla} sigla={t.sigla} color={t.color} pendiente={t.pendiente} aviso={t.aviso} porCambiar={t.porCambiar} size="sm" />
                      ))}
                      {!d.turnos?.length && d.ausencia ? <span className={s.ausencia}>{AUSENCIA_CORTA[d.ausencia]}</span> : null}
                    </span>
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <LeyendaMes semanas={semanas} />
    </section>
  );
}

/** Leyenda del mes: solo lo que aparece en él (festivos, abreviaturas de ausencia e íconos de los turnos). */
function LeyendaMes({ semanas }: { semanas: DiaMes[][] }) {
  const dias = semanas.flat();
  const partes: ReactNode[] = [];
  if (dias.some((d) => d.festivo)) {
    partes.push(
      <span key="festivo" className={s.leyendaItem}>
        <span className={s.festivoMuestra} aria-hidden="true" />
        Festivo
      </span>,
    );
  }
  for (const tipo of Object.keys(AUSENCIA_CORTA) as TipoAusencia[]) {
    if (dias.some((d) => !d.turnos?.length && d.ausencia === tipo)) {
      partes.push(<span key={tipo}>{`${AUSENCIA_CORTA[tipo]}: ${NOMBRE_AUSENCIA[tipo].toLocaleLowerCase('es-ES')}`}</span>);
    }
  }
  const turnos = dias.flatMap((d) => d.turnos ?? []);
  if (turnos.some((t) => t.pendiente)) {
    partes.push(
      <span key="pendiente" className={s.leyendaItem}>
        <Clock aria-hidden="true" className={s.leyendaIcono} />
        Cambio pendiente
      </span>,
    );
  }
  if (turnos.some((t) => t.aviso)) {
    partes.push(
      <span key="aviso" className={s.leyendaItem}>
        <TriangleAlert aria-hidden="true" className={cx(s.leyendaIcono, s.leyendaAviso)} />
        Aviso de regla
      </span>,
    );
  }
  if (turnos.some((t) => t.porCambiar)) {
    partes.push(
      <span key="porCambiar" className={s.leyendaItem}>
        <UserX aria-hidden="true" className={s.leyendaIcono} />
        Por cambiar
      </span>,
    );
  }
  if (!partes.length) return null;
  return (
    <p className={s.leyenda}>
      {partes.map((p, i) => (
        <Fragment key={i}>
          {i > 0 ? (
            <span className={s.sep} aria-hidden="true">
              ·
            </span>
          ) : null}
          {p}
        </Fragment>
      ))}
    </p>
  );
}
