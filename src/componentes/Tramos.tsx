'use client';

// Repartir un turno por tramos (S03, S14): dónde se corta y quién hace cada parte. Un tramo puede
// quedarse con quien tiene el turno; el jefe puede dejar uno sin cubrir. El pase de guardia, si lo
// hay, es de quien hace el último tramo.

import { useId } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { local } from '@/lib/fechas';
import { Button, IconButton } from './Button';
import s from './Tramos.module.css';

export interface TramoEditado {
  /** ISO */
  inicio: string;
  fin: string;
  /** '' sin elegir; null sin cubrir (solo el jefe). */
  personaId: string | null | '';
}

const MEDIA_HORA = 30 * 60_000;

/** Los cortes posibles: cada media hora entre el inicio y el fin, sin tocarlos. */
function cortesPosibles(inicioIso: string, finIso: string): string[] {
  const ini = Date.parse(inicioIso);
  const fin = Date.parse(finIso);
  const lista: string[] = [];
  for (let t = Math.ceil((ini + 1) / MEDIA_HORA) * MEDIA_HORA; t < fin; t += MEDIA_HORA) lista.push(new Date(t).toISOString());
  return lista;
}

/** Un corte por defecto: a mitad del turno, en hora en punto (09:00–09:00 se parte a las 21:00). */
export function corteMitad(inicioIso: string, finIso: string): string {
  const mitad = (Date.parse(inicioIso) + Date.parse(finIso)) / 2;
  return new Date(Math.round(mitad / 3_600_000) * 3_600_000).toISOString();
}

/** Los tramos a partir de los cortes y de quién hace cada uno. */
export function tramosDe(inicioIso: string, finIso: string, cortes: string[], personas: Array<string | null | ''>): TramoEditado[] {
  const bordes = [inicioIso, ...cortes, finIso];
  return bordes.slice(0, -1).map((b, i) => ({ inicio: b, fin: bordes[i + 1], personaId: personas[i] ?? '' }));
}

export function EditorTramos({
  inicioIso,
  finIso,
  zona,
  fechaTurno,
  cortes,
  personas,
  opciones,
  sinCubrir = false,
  errores = [],
  onCambio,
}: {
  inicioIso: string;
  finIso: string;
  zona: string;
  /** Día local del turno, para marcar las horas del día siguiente. */
  fechaTurno: string;
  cortes: string[];
  personas: Array<string | null | ''>;
  /** Quién puede hacer un tramo: «Tú» y los compañeros, o el equipo entero si es el jefe. */
  opciones: Array<{ id: string; nombre: string }>;
  /** El jefe puede dejar un tramo sin nadie. */
  sinCubrir?: boolean;
  /** Un texto por tramo, si falta elegir a alguien. */
  errores?: Array<string | undefined>;
  onCambio: (cortes: string[], personas: Array<string | null | ''>) => void;
}) {
  const base = useId();
  const posibles = cortesPosibles(inicioIso, finIso);
  const hora = (iso: string) => {
    const l = local(iso, zona);
    return `${l.hora}${l.fecha > fechaTurno ? ' (+1)' : ''}`;
  };
  const tramos = tramosDe(inicioIso, finIso, cortes, personas);
  const SIN = '__sin__';

  function cambiarCorte(i: number, iso: string) {
    const nuevos = [...cortes];
    nuevos[i] = iso;
    // los cortes siguientes no pueden quedar antes que este
    for (let j = i + 1; j < nuevos.length; j++) if (nuevos[j] <= nuevos[j - 1]) nuevos[j] = posibles.find((p) => p > nuevos[j - 1]) ?? nuevos[j - 1];
    onCambio(nuevos, personas);
  }

  return (
    <fieldset className={s.tramos}>
      <legend className={s.legend}>Tramos</legend>
      <ol className={s.lista}>
        {tramos.map((t, i) => {
          const ultimo = i === tramos.length - 1;
          const idHasta = `${base}-hasta-${i}`;
          const idQuien = `${base}-quien-${i}`;
          const error = errores[i];
          return (
            <li key={i} className={s.tramo}>
              <span className={s.numero} aria-hidden="true">
                {i + 1}
              </span>
              <div className={s.campos}>
                <div className={s.horas}>
                  <span className="num">{hora(t.inicio)}</span>
                  <span aria-hidden="true">→</span>
                  {ultimo ? (
                    <span className="num">{hora(t.fin)}</span>
                  ) : (
                    <>
                      <label className={s.oculto} htmlFor={idHasta}>
                        Hasta qué hora va el tramo {i + 1}
                      </label>
                      <select id={idHasta} className={s.select} value={t.fin} onChange={(e) => cambiarCorte(i, e.target.value)}>
                        {posibles
                          .filter((p) => p > t.inicio && (i + 1 >= cortes.length || p < cortes[i + 1]))
                          .map((p) => (
                            <option key={p} value={p}>
                              {hora(p)}
                            </option>
                          ))}
                      </select>
                    </>
                  )}
                </div>
                <label className={s.etiqueta} htmlFor={idQuien}>
                  Quién hace el tramo {i + 1}
                </label>
                <select
                  id={idQuien}
                  className={s.select}
                  value={t.personaId === null ? SIN : t.personaId}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${idQuien}-error` : undefined}
                  onChange={(e) => {
                    const nuevas = [...personas];
                    nuevas[i] = e.target.value === SIN ? null : e.target.value;
                    onCambio(cortes, nuevas);
                  }}
                >
                  <option value="">Elige quién</option>
                  {opciones.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nombre}
                    </option>
                  ))}
                  {sinCubrir ? <option value={SIN}>Sin cubrir</option> : null}
                </select>
                {error ? (
                  <p id={`${idQuien}-error`} className={s.error}>
                    {error}
                  </p>
                ) : null}
                {ultimo && tramos.length > 1 ? <p className={s.nota}>Este tramo cierra el turno: si hay pase de guardia, es suyo.</p> : null}
              </div>
              {tramos.length > 2 && !ultimo ? (
                <IconButton
                  label={`Quitar el corte de las ${hora(t.fin)}`}
                  onClick={() => {
                    const c = cortes.filter((_, j) => j !== i);
                    const p = personas.filter((_, j) => j !== i + 1);
                    onCambio(c, p);
                  }}
                >
                  <Trash2 aria-hidden="true" />
                </IconButton>
              ) : null}
            </li>
          );
        })}
      </ol>
      {tramos.length < 4 ? (
        <Button
          size="sm"
          variant="ghost"
          icon={<Plus aria-hidden="true" />}
          onClick={() => {
            // Parte en dos el tramo más largo, por la mitad.
            let mayor = 0;
            tramos.forEach((t, i) => {
              if (Date.parse(t.fin) - Date.parse(t.inicio) > Date.parse(tramos[mayor].fin) - Date.parse(tramos[mayor].inicio)) mayor = i;
            });
            const nuevo = corteMitad(tramos[mayor].inicio, tramos[mayor].fin);
            if (nuevo <= tramos[mayor].inicio || nuevo >= tramos[mayor].fin) return;
            const c = [...cortes, nuevo].sort();
            const p = [...personas];
            p.splice(mayor + 1, 0, '');
            onCambio(c, p);
          }}
        >
          Partir en un tramo más
        </Button>
      ) : null}
    </fieldset>
  );
}
