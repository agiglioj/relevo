// Saca el calendario de los meses de una planilla, con el diseño de Relevo, en Excel.
// Uso: node --experimental-strip-types --no-warnings scripts/calendario.mts planilla.xlsx salida.xlsx
// Es lo que hará la ruta GET /api/planilla con los turnos de la base; aquí salen de la planilla de
// Miramar leída con su formato. Todos los meses salen como tentativos: nadie los ha validado.

import { readFileSync, writeFileSync } from 'node:fs';
import { escribirCalendario, leerPlanilla } from '../src/lib/planillaExcel.ts';
import { calendarioMes, turnosPorDia, type TipoCalendario } from '../src/lib/planilla.ts';
import { COBERTURA_PLANILLA_MIRAMAR, FORMATO_MIRAMAR } from '../src/lib/planillaEjemplo.ts';

const [entrada, salida] = process.argv.slice(2);
if (!entrada || !salida) {
  console.error('Uso: scripts/calendario.mts planilla.xlsx salida.xlsx');
  process.exit(2);
}
const FESTIVOS = new Map<string, string>([
  ['2026-12-08', 'Inmaculada Concepción'],
  ['2026-12-24', 'Nochebuena'],
  ['2026-12-25', 'Navidad'],
  ['2026-12-26', 'San Esteban'],
  ['2026-12-31', 'Nochevieja'],
  ['2027-01-01', 'Año Nuevo'],
  ['2027-01-06', 'Reyes'],
  ['2027-01-20', 'San Sebastián'],
  ['2027-03-01', 'Día de les Illes Balears'],
  ['2027-03-25', 'Jueves Santo'],
  ['2027-03-26', 'Viernes Santo'],
  ['2027-03-29', 'Lunes de Pascua'],
]);
const TIPOS: TipoCalendario[] = [
  { tipo: 'g24', sigla: 'G24', nombre: 'Guardia 24 h', color: 'rosa', inicio: '09:00', fin: '09:00', destacado: true },
  { tipo: 'd12', sigla: 'D12', nombre: 'Día 12 h', color: 'verde', inicio: '09:00', fin: '21:00' },
  { tipo: 'm6', sigla: 'M6', nombre: 'Mañana 6 h', color: 'ambar', inicio: '09:00', fin: '15:00' },
];
const r = await leerPlanilla(readFileSync(entrada), FORMATO_MIRAMAR, { festivos: new Set(FESTIVOS.keys()), cobertura: COBERTURA_PLANILLA_MIRAMAR });
const turnos = turnosPorDia(r.lectura);
const meses = [...new Set(r.lectura.dias.map((d) => d.fecha.slice(0, 7)))].map((am) => {
  const [a, m] = am.split('-').map(Number);
  return calendarioMes(a, m, turnos, TIPOS, FESTIVOS);
});
const hoy = new Date().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });
writeFileSync(salida, await escribirCalendario(meses, TIPOS, { unidad: 'UCI · Juaneda Miramar · Medicina', generado: hoy }));
console.log(`${meses.length} meses en ${salida}`);
