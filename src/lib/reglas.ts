// Las reglas que el motor sabe evaluar y cómo se leen: el descanso mínimo entre bloques de trabajo
// y el máximo de trabajo continuo, en minutos; la compañía que necesita una persona en un tipo de
// turno; el descanso después de un tipo de turno (la guardia de un hospital público) y cuántas
// veces al mes se puede hacer un tipo de turno.

export type ClaveRegla = 'descanso_entre_turnos' | 'trabajo_continuo' | 'acompanado' | 'descanso_tras_turno' | 'maximo_al_mes';
/** Qué lleva cada regla: horas; una persona y un turno; un turno y horas; un turno y cuántas veces. */
export type FormaRegla = 'horas' | 'compania' | 'tras_turno' | 'al_mes';
export type Dureza = 'absoluta' | 'relativa' | 'preferencia';

export interface FilaRegla {
  id: string;
  clave: ClaveRegla;
  nodo_id: string;
  estamento_id: string | null;
  persona_id: string | null;
  valores: { minutos?: number; tipo_turno_id?: string; veces?: number; valorado?: boolean };
  dureza: Dureza;
  compensable: boolean;
  fuente: string | null;
  vigente_desde: string | null;
  vigente_hasta: string | null;
  activa: boolean;
}

export const COLUMNAS_REGLA = 'id,clave,nodo_id,estamento_id,persona_id,valores,dureza,compensable,fuente,vigente_desde,vigente_hasta,activa';

/** Las que llevan horas, el rótulo del campo y un ejemplo. */
export const REGLA: Record<ClaveRegla, { nombre: string; ayuda: string; forma: FormaRegla; horas?: { valor: string; ejemplo: number } }> = {
  descanso_entre_turnos: {
    nombre: 'Descanso mínimo entre turnos',
    ayuda: 'Lo que tiene que quedar libre entre el fin de un bloque de trabajo y el siguiente. Los turnos pegados cuentan como un solo bloque.',
    forma: 'horas',
    horas: { valor: 'Horas de descanso', ejemplo: 12 },
  },
  trabajo_continuo: {
    nombre: 'Máximo de trabajo continuo',
    ayuda: 'Lo más largo que puede ser un bloque de trabajo sin pausa: un turno solo o varios pegados.',
    forma: 'horas',
    horas: { valor: 'Horas seguidas como máximo', ejemplo: 24 },
  },
  acompanado: {
    nombre: 'Necesita compañía en el turno',
    ayuda: 'Esa persona no hace el turno sin nadie más: los días que lo tiene, el cuadrante pide una segunda persona, que ocupa el lugar que diga la guardia doble.',
    forma: 'compania',
  },
  descanso_tras_turno: {
    nombre: 'Descanso después de un turno',
    ayuda: 'Lo que tiene que quedar libre después de ese turno, aunque lo siguiente vaya pegado: en un hospital público, 24 h tras la guardia de entre semana y 36 h tras la de fin de semana.',
    forma: 'tras_turno',
    horas: { valor: 'Horas de descanso después', ejemplo: 24 },
  },
  maximo_al_mes: {
    nombre: 'Máximo de un turno al mes',
    ayuda: 'Cuántas veces al mes puede hacer cada persona ese turno: por ejemplo, tres módulos de tarde.',
    forma: 'al_mes',
  },
};

export const DUREZA: Record<Dureza, { nombre: string; ayuda: string }> = {
  absoluta: { nombre: 'Bloquea', ayuda: 'No deja publicar ni cambiar un turno que la incumpla.' },
  relativa: { nombre: 'Pide motivo', ayuda: 'Deja hacerlo con un motivo, y queda registrado.' },
  preferencia: { nombre: 'Solo orienta', ayuda: 'Se avisa, pero no frena nada.' },
};

/** Una fila de la cobertura vigente de la unidad, con el turno cuyo lugar ocupa la persona de más. */
export interface FilaDoble {
  tipo: string;
  /** null: cualquier día */
  clase: 'laborable' | 'fin_de_semana' | 'festivo' | null;
  requeridas: number;
  tope: number | null;
  /** Lo requerido es un mínimo y nadie sobra (la mañana de un hospital público). */
  sinTope: boolean;
  reemplaza: string | null;
}

const ORDEN_CLASES: FilaDoble['clase'][] = [null, 'laborable', 'fin_de_semana', 'festivo'];

/** Las clases de día de la cobertura, en orden. Sin fila propia, los festivos van con el fin de semana. */
export function clasesDe(filas: FilaDoble[]): Array<{ clase: FilaDoble['clase']; titulo: string; cuando: string }> {
  const festivos = filas.some((f) => f.clase === 'festivo');
  return ORDEN_CLASES.filter((c) => filas.some((f) => f.clase === c)).map((clase) => {
    if (clase === 'laborable') return { clase, titulo: 'De lunes a viernes', cuando: 'de lunes a viernes' };
    if (clase === 'fin_de_semana')
      return festivos
        ? { clase, titulo: 'Sábados y domingos', cuando: 'los sábados y domingos' }
        : { clase, titulo: 'Sábados, domingos y festivos', cuando: 'los sábados, domingos y festivos' };
    if (clase === 'festivo') return { clase, titulo: 'Festivos', cuando: 'los festivos' };
    return { clase, titulo: 'Todos los días', cuando: 'todos los días' };
  });
}

/** «La segunda persona ocupa el lugar del D12 de lunes a viernes y del M6 los sábados, domingos y festivos.» */
export function textoDoble(tipo: string, filas: FilaDoble[], sigla: (id: string) => string): string | null {
  const partes = clasesDe(filas).flatMap(({ clase, cuando }) => {
    const f = filas.find((x) => x.clase === clase && x.tipo === tipo && x.reemplaza);
    return f?.reemplaza ? [`del ${sigla(f.reemplaza)} ${cuando}`] : [];
  });
  if (!partes.length) return null;
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0];
  return `La segunda persona ocupa el lugar ${lista}.`;
}
