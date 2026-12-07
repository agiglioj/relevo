// Una ausencia en una lista (S07, S15): qué es, de cuándo a cuándo, en qué está y, para el jefe,
// cuántos turnos deja por cubrir. Los compañeros nunca ven esta tarjeta: solo que no está disponible.

import type { ReactNode } from 'react';
import { CalendarOff } from 'lucide-react';
import { Badge, type Tono } from './Badge';
import { EmptyState } from './Banner';
import s from './Ausencias.module.css';

export type EstadoAusencia = 'solicitada' | 'aprobada' | 'rechazada' | 'anulada';

const ESTADO: Record<EstadoAusencia, { texto: string; tono: Tono }> = {
  solicitada: { texto: 'Pendiente del jefe', tono: 'warning' },
  aprobada: { texto: 'En vigor', tono: 'success' },
  rechazada: { texto: 'No aprobada', tono: 'danger' },
  anulada: { texto: 'Anulada', tono: 'neutral' },
};

export interface AusenciaVista {
  id: string;
  /** «Baja (no disponible)», «Vacaciones»… */
  tipo: string;
  /** «del 8 al 10 de diciembre» */
  fechas: string;
  detalle?: string | null;
  estado: EstadoAusencia;
  /** Solo en la vista del jefe. */
  persona?: string;
  /** «2 turnos por cubrir» o «Se cruza con 1 turno: sigue a su nombre». */
  turnos?: string;
}

export function TarjetaAusencia({ a, acciones }: { a: AusenciaVista; acciones?: ReactNode }) {
  const e = ESTADO[a.estado];
  return (
    <article className={s.tarjeta} id={`a-${a.id}`} aria-label={`${a.persona ? `${a.persona}: ` : ''}${a.tipo} ${a.fechas}`}>
      <div className={s.cabeza}>
        <span className={s.tipo}>{a.persona ? `${a.persona} · ${a.tipo}` : a.tipo}</span>
        <Badge tone={e.tono}>{e.texto}</Badge>
      </div>
      <p className={s.fechas}>{a.fechas}</p>
      {a.detalle ? <p className={s.detalle}>{a.detalle}</p> : null}
      {a.turnos ? <p className={s.turnos}>{a.turnos}</p> : null}
      {acciones ? <div className={s.acciones}>{acciones}</div> : null}
    </article>
  );
}

export function ListaAusencias({ ausencias, vacio, acciones }: { ausencias: AusenciaVista[]; vacio: string; acciones?: (a: AusenciaVista) => ReactNode }) {
  if (!ausencias.length)
    return (
      <EmptyState icon={<CalendarOff />} title={vacio}>
        {null}
      </EmptyState>
    );
  return (
    <ul className={s.lista}>
      {ausencias.map((a) => (
        <li key={a.id}>
          <TarjetaAusencia a={a} acciones={acciones?.(a)} />
        </li>
      ))}
    </ul>
  );
}
