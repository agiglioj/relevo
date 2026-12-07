// Las cuentas de horas de una persona: lo asignado en el mes (publicado o hecho, con el pase de
// guardia de quien cierra el turno), lo realizado según el libro de horas y la jornada que le toca
// por contrato, prorrateada por los días en que el contrato está vigente.

import { primerDia, ultimoDia } from './fechas';
import type { TurnoLogico } from './vista';

export interface ContratoJornada {
  jornada_minutos: number;
  jornada_periodo: 'semana' | 'mes' | 'ejercicio';
  vigente_desde: string;
  vigente_hasta: string | null;
}

export const NOMBRE_PERIODO: Record<ContratoJornada['jornada_periodo'], string> = {
  semana: 'a la semana',
  mes: 'al mes',
  ejercicio: 'al año',
};

function dias(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Minutos de jornada que tocan entre dos fechas (ambas incluidas), sumando todos los contratos. */
export function jornadaEntre(contratos: ContratoJornada[], desde: string, hasta: string): number {
  let total = 0;
  for (const k of contratos) {
    const ini = k.vigente_desde > desde ? k.vigente_desde : desde;
    const fin = k.vigente_hasta && k.vigente_hasta < hasta ? k.vigente_hasta : hasta;
    if (fin < ini || !k.jornada_minutos) continue;
    // Cada día vale lo que le toca en su periodo: un mes, su parte del mes; un año, su parte del año.
    for (let f = ini; f <= fin; ) {
      const anio = Number(f.slice(0, 4));
      const mes = Number(f.slice(5, 7));
      const finTramo = [fin, ultimoDia(anio, mes)].sort()[0];
      const n = dias(f, finTramo);
      if (k.jornada_periodo === 'mes') total += (k.jornada_minutos * n) / dias(primerDia(anio, mes), ultimoDia(anio, mes));
      else if (k.jornada_periodo === 'ejercicio') total += (k.jornada_minutos * n) / dias(`${anio}-01-01`, `${anio}-12-31`);
      else total += (k.jornada_minutos * n) / 7;
      const siguiente = new Date(Date.parse(`${finTramo}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      f = siguiente;
    }
  }
  return Math.round(total);
}

export function jornadaDelMes(contratos: ContratoJornada[], anio: number, mes: number): number {
  return jornadaEntre(contratos, primerDia(anio, mes), ultimoDia(anio, mes));
}

/** Minutos de pase de cada tipo de turno (solo los que tienen). */
export type PasePorTipo = Map<string, number>;

/**
 * Lo asignado a una persona en un mes: sus turnos o tramos publicados y hechos, con el pase si su
 * tramo es el que cierra el turno. Lo que está en borrador va aparte.
 */
export function asignadasDelMes(
  logicos: TurnoLogico[],
  personaId: string,
  anio: number,
  mes: number,
  pase: PasePorTipo,
): { asignadas: number; borrador: number; porTipo: Map<string, number> } {
  const desde = primerDia(anio, mes);
  const hasta = ultimoDia(anio, mes);
  let asignadas = 0;
  let borrador = 0;
  const porTipo = new Map<string, number>();
  for (const t of logicos) {
    if (t.fecha < desde || t.fecha > hasta) continue;
    const ultimo = t.tramos[t.tramos.length - 1];
    for (const tr of t.tramos) {
      if (tr.personaId !== personaId) continue;
      const min = Math.round((Date.parse(tr.finIso) - Date.parse(tr.inicioIso)) / 60_000) + (tr === ultimo ? (pase.get(t.tipo) ?? 0) : 0);
      if (tr.estado === 'borrador') {
        borrador += min;
        continue;
      }
      asignadas += min;
      porTipo.set(t.tipo, (porTipo.get(t.tipo) ?? 0) + min);
    }
  }
  return { asignadas, borrador, porTipo };
}

export interface FilaMovimiento {
  id: string;
  tipo: 'realizado' | 'cambio_hora' | 'saldo_anterior' | 'pago_extra' | 'ajuste';
  minutos: number;
  fecha: string;
  ejercicio: number;
  periodo: number;
  en_jornada: boolean;
  motivo: string | null;
  autor_id: string | null;
  created_at: string;
}

export const COLUMNAS_MOVIMIENTO = 'id,tipo,minutos,fecha,ejercicio,periodo,en_jornada,motivo,autor_id,created_at';

/** Lo hecho de un mes según el libro de horas: los turnos que terminaron, el pase y el cambio de hora. */
export function realizadasDe(movs: FilaMovimiento[]): number {
  return movs.filter((m) => m.tipo === 'realizado' || m.tipo === 'cambio_hora').reduce((s, m) => s + m.minutos, 0);
}

/** Lo que el jefe apuntó a mano: saldo de otro año, ajustes y horas pagadas como extra. */
export function apuntesDe(movs: FilaMovimiento[]): number {
  return movs.filter((m) => m.tipo === 'ajuste' || m.tipo === 'saldo_anterior' || m.tipo === 'pago_extra').reduce((s, m) => s + m.minutos, 0);
}

export const NOMBRE_MOVIMIENTO: Record<FilaMovimiento['tipo'], string> = {
  realizado: 'Turno hecho',
  cambio_hora: 'Cambio de hora',
  saldo_anterior: 'Saldo de otro año',
  pago_extra: 'Pagadas como extra',
  ajuste: 'Ajuste',
};

/** Cómo se lee un apunte en el informe: el tipo y, si lo hay, el concepto. */
export function textoMovimiento(m: Pick<FilaMovimiento, 'tipo' | 'motivo'>): string {
  if (m.tipo === 'realizado' && m.motivo === 'Pase de guardia') return 'Pase de guardia';
  return m.motivo && m.tipo !== 'cambio_hora' ? `${NOMBRE_MOVIMIENTO[m.tipo]}: ${m.motivo}` : NOMBRE_MOVIMIENTO[m.tipo];
}
