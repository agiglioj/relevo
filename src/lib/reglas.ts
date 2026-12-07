// Las reglas que el motor sabe evaluar y cómo se leen. Hoy son dos, las dos en minutos: el descanso
// mínimo entre bloques de trabajo y el máximo de trabajo continuo.

export type ClaveRegla = 'descanso_entre_turnos' | 'trabajo_continuo';
export type Dureza = 'absoluta' | 'relativa' | 'preferencia';

export interface FilaRegla {
  id: string;
  clave: ClaveRegla;
  nodo_id: string;
  estamento_id: string | null;
  persona_id: string | null;
  valores: { minutos?: number };
  dureza: Dureza;
  compensable: boolean;
  fuente: string | null;
  vigente_desde: string | null;
  vigente_hasta: string | null;
  activa: boolean;
}

export const COLUMNAS_REGLA = 'id,clave,nodo_id,estamento_id,persona_id,valores,dureza,compensable,fuente,vigente_desde,vigente_hasta,activa';

export const REGLA: Record<ClaveRegla, { nombre: string; valor: string; ayuda: string; ejemplo: number }> = {
  descanso_entre_turnos: {
    nombre: 'Descanso mínimo entre turnos',
    valor: 'Horas de descanso',
    ayuda: 'Lo que tiene que quedar libre entre el fin de un bloque de trabajo y el siguiente. Los turnos pegados cuentan como un solo bloque.',
    ejemplo: 12,
  },
  trabajo_continuo: {
    nombre: 'Máximo de trabajo continuo',
    valor: 'Horas seguidas como máximo',
    ayuda: 'Lo más largo que puede ser un bloque de trabajo sin pausa: un turno solo o varios pegados.',
    ejemplo: 24,
  },
};

export const DUREZA: Record<Dureza, { nombre: string; ayuda: string }> = {
  absoluta: { nombre: 'Bloquea', ayuda: 'No deja publicar ni cambiar un turno que la incumpla.' },
  relativa: { nombre: 'Pide motivo', ayuda: 'Deja hacerlo con un motivo, y queda registrado.' },
  preferencia: { nombre: 'Solo orienta', ayuda: 'Se avisa, pero no frena nada.' },
};
