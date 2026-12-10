// Cómo se trata cada tipo de ausencia: la baja, los cursos y lo demás entran solos; las vacaciones
// y los permisos los aprueba el jefe. Lo usan el formulario y las listas, en el servidor y en el navegador.

import type { TipoAusencia } from './turnos';

/** Lo que pasa con cada tipo de ausencia: si entra sola o la aprueba el jefe, y qué pasa con los turnos. */
export const COMO_AUSENCIA: Record<TipoAusencia, { etiqueta: string; ayuda: string; turnos: (uno: boolean) => string; directa: boolean }> = {
  no_disponible: {
    etiqueta: 'Baja (no disponible)',
    ayuda: 'Entra sin aprobación y tu jefe recibe el aviso. Mientras dura, nadie te puede poner turnos. No se pide el motivo: tus compañeros solo ven que no estás disponible.',
    turnos: (uno) => (uno ? 'Queda por cubrir y tu jefe recibe el aviso.' : 'Quedan por cubrir y tu jefe recibe el aviso.'),
    directa: true,
  },
  curso_congreso: {
    etiqueta: 'Curso o congreso',
    ayuda: 'Entra sin aprobación. Si se cruza con un turno, te avisa, pero el turno sigue a tu nombre.',
    turnos: (uno) => (uno ? 'Sigue a tu nombre: si no vas a hacerlo, pide un cambio.' : 'Siguen a tu nombre: si no vas a hacerlos, pide un cambio.'),
    directa: true,
  },
  otro: {
    etiqueta: 'Otro motivo',
    ayuda: 'Entra sin aprobación. Si se cruza con un turno, te avisa, pero el turno sigue a tu nombre.',
    turnos: (uno) => (uno ? 'Sigue a tu nombre: si no vas a hacerlo, pide un cambio.' : 'Siguen a tu nombre: si no vas a hacerlos, pide un cambio.'),
    directa: true,
  },
  vacaciones: {
    etiqueta: 'Vacaciones',
    ayuda: 'Las aprueba tu jefe. Aprobadas, tus turnos de esas fechas quedan por cubrir y nadie te puede poner otros.',
    turnos: (uno) => (uno ? 'Si te las aprueban, queda por cubrir.' : 'Si te las aprueban, quedan por cubrir.'),
    directa: false,
  },
  permiso: {
    etiqueta: 'Permiso',
    ayuda: 'Lo aprueba tu jefe. Aprobado, tus turnos de esas fechas quedan por cubrir y nadie te puede poner otros.',
    turnos: (uno) => (uno ? 'Si te lo aprueban, queda por cubrir.' : 'Si te lo aprueban, quedan por cubrir.'),
    directa: false,
  },
  reduccion: {
    etiqueta: 'Día de reducción de jornada',
    ayuda: 'Lo aprueba tu jefe y gasta de tu bolsa de reducción las horas de mañana de ese día. Aprobado, ese día nadie te puede poner turnos.',
    turnos: (uno) => (uno ? 'Si te lo aprueban, queda por cubrir.' : 'Si te lo aprueban, quedan por cubrir.'),
    directa: false,
  },
};

export interface TurnoEnFechas {
  inicioIso: string;
  finIso: string;
  /** «Mar 29 dic · G24 09:00–09:00 (+1)» */
  etiqueta: string;
}

