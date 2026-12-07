// Tipos del dominio que usan los componentes. Los valores son los mismos que acepta el esquema
// (replica/esquema.sql); los nombres visibles van en español de España.

export const COLORES_TURNO = ['ambar', 'naranja', 'rosa', 'violeta', 'azul', 'cian', 'verde', 'oliva', 'gris'] as const;
export type ColorTurno = (typeof COLORES_TURNO)[number];

export const NOMBRE_COLOR: Record<ColorTurno, string> = {
  ambar: 'Ámbar',
  naranja: 'Naranja',
  rosa: 'Rosa',
  violeta: 'Violeta',
  azul: 'Azul',
  cian: 'Cian',
  verde: 'Verde',
  oliva: 'Oliva',
  gris: 'Gris',
};

export type EstadoTurno = 'borrador' | 'publicado' | 'realizado' | 'fraccionado' | 'anulado';
export type TipoSolicitud = 'permuta' | 'traspaso' | 'fraccionamiento' | 'horas';
export type EstadoSolicitud = 'pendiente_colega' | 'pendiente_jefe' | 'aprobada' | 'rechazada' | 'cancelada' | 'caducada';
export type EstadoOferta = 'abierta' | 'asignada' | 'cerrada' | 'anulada';
export type TipoAusencia = 'vacaciones' | 'permiso' | 'curso_congreso' | 'otro' | 'no_disponible';

export const NOMBRE_SOLICITUD: Record<TipoSolicitud, string> = {
  permuta: 'Permuta',
  traspaso: 'Cesión de turno',
  fraccionamiento: 'Reparto por tramos',
  horas: 'Corrección de horas',
};

export const NOMBRE_AUSENCIA: Record<TipoAusencia, string> = {
  vacaciones: 'Vacaciones',
  permiso: 'Permiso',
  curso_congreso: 'Curso o congreso',
  otro: 'Otro motivo',
  no_disponible: 'No disponible',
};

/** Un turno tal como lo pinta una etiqueta, una fila o una tarjeta. */
export interface TurnoVista {
  sigla: string;
  color: ColorTurno;
  nombre: string;
  inicio: string;
  fin: string;
  diaSiguiente?: boolean;
  abierto?: boolean;
  pendiente?: boolean;
  fraccionado?: boolean;
  aviso?: boolean;
  /** Su titular tiene una ausencia aprobada en esas horas: hay que cambiarlo. */
  porCambiar?: boolean;
}
