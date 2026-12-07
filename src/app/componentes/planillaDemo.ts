// Datos ficticios para las piezas de la planilla: un diciembre inventado con la forma de la
// planilla de Miramar (guardia, turno de 12 h y de 6 h entre semana; guardia y 6 h el fin de
// semana y los festivos; una persona que no hace la guardia sola; otra con los martes desde las
// 15:00 y el último sábado). Ningún nombre es de una persona real.

import { calendarioMes, diaSemanaIso, sumarDias, type TipoCalendario, type TurnoLeido } from '@/lib/planilla';

const ROTA = ['Serra', 'Vidal', 'Coll', 'Roig', 'Mas', 'Ferrer', 'Bauzà', 'Oliver', 'Llull'];
const NO_VA_SOLA = 'Pons';
const MARTES = 'Sastre';

const g = (p: string): TurnoLeido => ({ tipo: 'g24', tramos: [{ persona: p, franjas: ['M', 'T', 'N'], inicio: '09:00', fin: '09:00', diaSiguiente: true }] });
const partida = (manana: string, resto: string): TurnoLeido => ({
  tipo: 'g24',
  tramos: [
    { persona: manana, franjas: ['M'], inicio: '09:00', fin: '15:00', diaSiguiente: false },
    { persona: resto, franjas: ['T', 'N'], inicio: '15:00', fin: '09:00', diaSiguiente: true },
  ],
});
const d12 = (p: string): TurnoLeido => ({ tipo: 'd12', tramos: [{ persona: p, franjas: ['M', 'T'], inicio: '09:00', fin: '21:00', diaSiguiente: false }] });
const m6 = (p: string): TurnoLeido => ({ tipo: 'm6', tramos: [{ persona: p, franjas: ['M'], inicio: '09:00', fin: '15:00', diaSiguiente: false }] });

export const FESTIVOS_DEMO = new Map<string, string>([
  ['2026-12-08', 'Inmaculada Concepción'],
  ['2026-12-24', 'Nochebuena'],
  ['2026-12-25', 'Navidad'],
  ['2026-12-26', 'San Esteban'],
  ['2026-12-31', 'Nochevieja'],
  ['2027-01-01', 'Año Nuevo'],
]);
const DOBLES = new Set(['2026-12-04', '2026-12-12', '2026-12-18']);

function turnosDelDia(fecha: string, i: number): TurnoLeido[] {
  const especial = diaSemanaIso(fecha) >= 6 || FESTIVOS_DEMO.has(fecha);
  const a = ROTA[i % 9];
  const b = ROTA[(i + 3) % 9];
  const c = ROTA[(i + 6) % 9];
  if (DOBLES.has(fecha)) return especial ? [g(a), g(NO_VA_SOLA)] : [g(a), g(NO_VA_SOLA), m6(c)];
  if (fecha === '2026-12-26') return [g(MARTES), m6(c)];
  if (especial) return [g(a), m6(c)];
  if (diaSemanaIso(fecha) === 2) return [partida(a, MARTES), d12(b), m6(c)];
  return [g(a), d12(b), m6(c)];
}

function turnosDemo(): Map<string, TurnoLeido[]> {
  const m = new Map<string, TurnoLeido[]>();
  for (let i = 0, f = '2026-12-01'; f <= '2027-01-03'; i++, f = sumarDias(f, 1)) m.set(f, turnosDelDia(f, i));
  return m;
}

// Los tipos de turno de Miramar con la etiqueta y el color de Relevo; la guardia va destacada.
export const TIPOS_CALENDARIO: TipoCalendario[] = [
  { tipo: 'g24', sigla: 'G24', nombre: 'Guardia 24 h', color: 'rosa', inicio: '09:00', fin: '09:00', destacado: true },
  { tipo: 'd12', sigla: 'D12', nombre: 'Día 12 h', color: 'verde', inicio: '09:00', fin: '21:00' },
  { tipo: 'm6', sigla: 'M6', nombre: 'Mañana 6 h', color: 'ambar', inicio: '09:00', fin: '15:00' },
];

export const MES_DEMO = calendarioMes(2026, 12, turnosDemo(), TIPOS_CALENDARIO, FESTIVOS_DEMO);
