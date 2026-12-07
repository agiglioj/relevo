'use client';

import { useId } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type { ColorTurno, TurnoVista } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import { Avatar, Badge } from './Badge';
import { EtiquetaTurno } from './EtiquetaTurno';
import s from './Cuadrante.module.css';

export interface DiaCuadrante {
  diaSemana: string;
  dia: number;
  /** «martes 8 de diciembre» */
  fechaLarga: string;
  festivo?: boolean;
  hoy?: boolean;
}

export type CeldaCuadrante = Pick<TurnoVista, 'sigla' | 'color' | 'nombre' | 'abierto' | 'pendiente' | 'aviso' | 'fraccionado' | 'porCambiar'>;

export interface FilaCuadrante {
  persona: string;
  celdas: Array<CeldaCuadrante | null>;
  /** Fila de turnos sin persona (huecos y ofertas). */
  sinCubrir?: boolean;
}

/** Cobertura de un tipo de turno un día: lo que hay frente a lo previsto. */
export interface CeldaCobertura {
  cubiertas: number;
  /** Personas previstas; vacío si la cobertura no dice nada de este turno. */
  requeridas: number | null;
  /** Personas de más; con motivo o sin él. */
  deMas?: number;
  deMasSinMotivo?: number;
  /**
   * Ese día un turno ocupa el lugar de otro (la guardia que va con dos): «una va en lugar del turno
   * de 12 h» en la guardia, «lo cubre la guardia doble» en el turno cubierto.
   */
  reemplazo?: string;
}

export interface FilaCobertura {
  sigla: string;
  color: ColorTurno;
  nombre: string;
  celdas: CeldaCobertura[];
}

function textoCobertura(c: CeldaCobertura): { visible: string; lector: string; estado: 'ok' | 'falta' | 'deMas' | 'deMasSinMotivo' | 'libre' } {
  const t = textoBase(c);
  return c.reemplazo ? { ...t, lector: `${t.lector}; ${c.reemplazo}` } : t;
}

function textoBase(c: CeldaCobertura): { visible: string; lector: string; estado: 'ok' | 'falta' | 'deMas' | 'deMasSinMotivo' | 'libre' } {
  if (c.requeridas === null) return { visible: String(c.cubiertas), lector: `${c.cubiertas}, sin límite`, estado: 'libre' };
  const base = `${c.cubiertas}/${c.requeridas}`;
  if (c.cubiertas < c.requeridas) return { visible: base, lector: `${base}, falta cubrir ${c.requeridas - c.cubiertas}`, estado: 'falta' };
  if (c.deMasSinMotivo) return { visible: `${base} +${c.deMas ?? c.deMasSinMotivo}`, lector: `${base}, ${c.deMasSinMotivo} de más sin motivo`, estado: 'deMasSinMotivo' };
  if (c.deMas) return { visible: `${base} +${c.deMas}`, lector: `${base}, ${c.deMas} de más con motivo`, estado: 'deMas' };
  return { visible: base, lector: `${base}, completo`, estado: 'ok' };
}

function mayuscula(t: string): string {
  return t.charAt(0).toLocaleUpperCase('es-ES') + t.slice(1);
}

/**
 * Cuadrante del jefe (S02, S12): personas por días. Se desplaza a lo ancho con la primera
 * columna fija; cada turno es un botón que abre su detalle.
 */
export function Cuadrante({
  titulo,
  dias,
  filas,
  cobertura,
  etiquetaCobertura = 'Cubiertos',
  coberturaPorTurno,
  estado,
  seleccion,
  onElegir,
}: {
  titulo: string;
  dias: DiaCuadrante[];
  filas: FilaCuadrante[];
  cobertura?: Array<{ cubiertos: number; requeridos: number }>;
  /** Qué cuenta la fila de cobertura: «Guardias cubiertas». */
  etiquetaCobertura?: string;
  /** Cobertura por tipo de turno, una fila por tipo: lo que hay frente a lo previsto. */
  coberturaPorTurno?: FilaCobertura[];
  estado?: 'borrador' | 'publicado';
  seleccion?: [number, number];
  onElegir?: (fila: number, col: number) => void;
}) {
  const id = useId();
  return (
    <section className={s.wrap} aria-labelledby={id}>
      <div className={s.cabecera}>
        <h3 id={id} className={s.titulo}>
          {titulo}
        </h3>
        {estado === 'borrador' ? <Badge tone="warning">Borrador sin publicar</Badge> : null}
        {estado === 'publicado' ? <Badge tone="success">Publicado</Badge> : null}
      </div>
      <div className={s.scroller} role="region" aria-label={`${titulo}, se desplaza a lo ancho`} tabIndex={0}>
        <table className={s.tabla}>
          <thead>
            <tr>
              <th scope="col" className={cx(s.persona, s.esquina)}>
                <span className="sr-only">Persona</span>
              </th>
              {dias.map((d) => (
                <th scope="col" key={d.fechaLarga} className={cx(s.dia, d.festivo && s.festivo, d.hoy && s.hoy)}>
                  <span className={s.dsem}>{d.diaSemana}</span>
                  <span className="num">{d.dia}</span>
                  {d.festivo ? <span className="sr-only">, festivo</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((f, i) => (
              <tr key={f.persona} className={f.sinCubrir ? s.filaHuecos : undefined}>
                <th scope="row" className={s.persona}>
                  {f.sinCubrir ? (
                    <span className={s.sinCubrir}>Sin cubrir</span>
                  ) : (
                    <span className={s.personaIn}>
                      <Avatar nombre={f.persona} size="sm" />
                      <span className={s.nombre}>{f.persona}</span>
                    </span>
                  )}
                </th>
                {f.celdas.map((c, j) => {
                  const elegida = seleccion?.[0] === i && seleccion?.[1] === j;
                  return (
                    <td key={dias[j]?.fechaLarga ?? j} className={cx(s.celda, elegida && s.elegida)}>
                      {c ? (
                        <button
                          type="button"
                          className={s.celdaBtn}
                          aria-pressed={elegida || undefined}
                          aria-label={`${f.sinCubrir ? 'Sin cubrir' : f.persona}, ${dias[j]?.fechaLarga}: ${c.nombre}${c.pendiente ? ', con un cambio pendiente' : ''}${c.aviso ? ', con aviso de regla' : ''}${c.porCambiar ? ', por cambiar' : ''}`}
                          onClick={() => onElegir?.(i, j)}
                        >
                          <EtiquetaTurno {...c} />
                        </button>
                      ) : (
                        <span className={s.vacio}>
                          <span aria-hidden="true">·</span>
                          <span className="sr-only">libre</span>
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {coberturaPorTurno ? (
            <tfoot>
              {coberturaPorTurno.map((fila, k) => (
                <tr key={fila.sigla} className={k === 0 ? s.primeraCob : undefined}>
                  <th scope="row" className={s.persona}>
                    <span className={s.cobTipo}>
                      <EtiquetaTurno sigla={fila.sigla} color={fila.color} nombre={fila.nombre} size="sm" />
                      <span className={s.pieTitulo} aria-hidden="true">
                        {fila.nombre}
                      </span>
                    </span>
                  </th>
                  {fila.celdas.map((c, j) => {
                    const t = textoCobertura(c);
                    return (
                      <td
                        key={dias[j]?.fechaLarga ?? j}
                        className={cx(s.cob, t.estado === 'falta' && s.falta, t.estado === 'deMasSinMotivo' && s.deMasSinMotivo, t.estado === 'deMas' && s.deMas)}
                        title={c.reemplazo ? mayuscula(c.reemplazo) : undefined}
                      >
                        <span className="num" aria-hidden="true">
                          {t.visible}
                          {c.reemplazo ? <ArrowLeftRight className={s.reemplazo} /> : null}
                        </span>
                        <span className="sr-only">{t.lector}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tfoot>
          ) : cobertura ? (
            <tfoot>
              <tr>
                <th scope="row" className={s.persona}>
                  <span className={s.pieTitulo}>{etiquetaCobertura}</span>
                </th>
                {cobertura.map((c, j) => {
                  const falta = c.cubiertos < c.requeridos;
                  return (
                    <td key={dias[j]?.fechaLarga ?? j} className={cx(s.cob, falta && s.falta)}>
                      <span className="num">
                        {c.cubiertos}/{c.requeridos}
                      </span>
                      {falta ? <span className="sr-only">, falta cubrir {c.requeridos - c.cubiertos}</span> : null}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}
