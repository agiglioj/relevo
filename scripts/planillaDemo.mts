// Planilla ficticia con el formato de la de Miramar, para probar la importación en local sin
// datos reales: diciembre de 2026 y enero de 2027 con las personas inventadas de la unidad de
// prueba (pruebas/pasarela/demo.sql). Guardia, turno de 12 h y de 6 h entre semana; guardia y
// 6 h el fin de semana y los festivos; una guardia doble algunos días; los martes, guardia
// partida (la mañana de uno y desde las 15:00 de Sastre).
// Uso: node --experimental-strip-types --no-warnings scripts/planillaDemo.mts [salida.xlsx]

import { writeFileSync } from 'node:fs';
import { diaSemanaIso, sumarDias, type TurnoLeido } from '../src/lib/planilla.ts';
import { FORMATO_MIRAMAR } from '../src/lib/planillaEjemplo.ts';
import { escribirPlanilla, rejillaMes } from './formatoUnidad.mts';

const ROTA = ['Serra', 'Vidal', 'Coll', 'Roig', 'Mas', 'Ferrer', 'Bauzà', 'Oliver', 'Llull'];
const NO_VA_SOLA = 'Pons';
const MARTES = 'Sastre';
const FESTIVOS = new Map<string, string>([
  ['2026-12-08', 'Inmaculada Concepción'],
  ['2026-12-24', 'Nochebuena'],
  ['2026-12-25', 'Navidad'],
  ['2026-12-26', 'San Esteban'],
  ['2026-12-31', 'Nochevieja'],
  ['2027-01-01', 'Año Nuevo'],
  ['2027-01-06', 'Reyes'],
  ['2027-01-20', 'San Sebastián'],
]);
const DOBLES = new Set(['2026-12-04', '2026-12-12', '2026-12-18', '2027-01-15', '2027-01-23']);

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

function turnosDelDia(fecha: string, i: number): TurnoLeido[] {
  const especial = diaSemanaIso(fecha) >= 6 || FESTIVOS.has(fecha);
  const a = ROTA[i % 9];
  const b = ROTA[(i + 3) % 9];
  const c = ROTA[(i + 6) % 9];
  if (DOBLES.has(fecha)) return especial ? [g(a), g(NO_VA_SOLA)] : [g(a), g(NO_VA_SOLA), m6(c)];
  if (especial) return [g(a), m6(c)];
  if (diaSemanaIso(fecha) === 2) return [partida(a, MARTES), d12(b), m6(c)];
  return [g(a), d12(b), m6(c)];
}

const turnos = new Map<string, TurnoLeido[]>();
for (let i = 0, f = '2026-12-01'; f <= '2027-02-07'; i++, f = sumarDias(f, 1)) turnos.set(f, turnosDelDia(f, i));
const meses = [
  [2026, 12],
  [2027, 1],
].map(([a, m]) => rejillaMes(a, m, turnos, FORMATO_MIRAMAR, FESTIVOS));
const salida = process.argv[2] ?? '/tmp/planilla-demo.xlsx';
writeFileSync(salida, await escribirPlanilla(meses, FORMATO_MIRAMAR, 'Planilla'));
console.log(`Planilla de prueba en ${salida}`);
