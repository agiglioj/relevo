// Comprueba los festivos que trae date-holidays contra los calendarios oficiales.
// Uso: node --experimental-strip-types scripts/festivos.mts [json PAÍS REGIÓN AÑO]
//
// Oficiales (Govern de les Illes Balears, calendario laboral general y local):
//   2026: https://www.caib.es/sites/calendarilaboral/es/aao_2026/
//   2027: https://www.caib.es/sites/calendarilaboral/es/aao_2027/
// Locales de Palma 2027: 20 de enero (San Sebastián) y 24 de junio (San Juan).

import { festivosPublicos } from '../src/lib/festivos.ts';

const OFICIALES: Record<number, string[]> = {
  2026: ['01-01', '01-06', '03-02', '04-02', '04-03', '04-06', '05-01', '08-15', '10-12', '12-08', '12-25', '12-26'],
  2027: ['01-01', '01-06', '03-01', '03-25', '03-26', '03-29', '05-01', '10-12', '11-01', '12-06', '12-08', '12-25'],
};
const LOCALES_PALMA: Record<number, string[]> = { 2026: ['01-20', '06-24'], 2027: ['01-20', '06-24'] };

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const diaSemana = (f: string) => DIAS[new Date(`${f}T12:00:00Z`).getUTCDay()];
const finde = (f: string) => [0, 6].includes(new Date(`${f}T12:00:00Z`).getUTCDay());

const [modo, pais, region, anio] = process.argv.slice(2);
if (modo === 'json') {
  const r = festivosPublicos(pais, region === '-' ? null : region, Number(anio));
  console.log(JSON.stringify(r.festivos));
  process.exit(0);
}

let fallos = 0;
for (const a of [2026, 2027]) {
  const r = festivosPublicos('ES', 'IB', a);
  const traidos = new Map(r.festivos.map((f) => [f.fecha.slice(5), f]));
  const oficiales = new Set(OFICIALES[a]);
  console.log(`\nES-IB ${a}: ${r.festivos.length} del calendario público (región conocida: ${r.regionConocida})`);
  for (const f of r.festivos) console.log(`  ${f.fecha} ${diaSemana(f.fecha).padEnd(9)} ${f.ambito.padEnd(8)} ${f.nombre}`);
  const sobran = [...traidos.keys()].filter((d) => !oficiales.has(d));
  const faltan = [...oficiales].filter((d) => !traidos.has(d));
  for (const d of sobran) {
    const f = `${a}-${d}`;
    const grave = !finde(f);
    if (grave) fallos++;
    console.log(`  ${grave ? 'SOBRA ENTRE SEMANA' : 'sobra (fin de semana)'}: ${f} ${diaSemana(f)}`);
  }
  for (const d of faltan) {
    const f = `${a}-${d}`;
    const grave = !finde(f);
    if (grave) fallos++;
    console.log(`  ${grave ? 'FALTA ENTRE SEMANA' : 'falta (fin de semana)'}: ${f} ${diaSemana(f)}`);
  }
  for (const d of LOCALES_PALMA[a]) {
    const f = `${a}-${d}`;
    console.log(`  local de Palma, no viene: ${f} ${diaSemana(f)}${traidos.has(d) ? ' (¡viene!)' : ''}`);
  }
}

const cl = festivosPublicos('CL', 'RM', 2027);
console.log(`\nCL-RM 2027: ${cl.festivos.length} (región conocida: ${cl.regionConocida}; si no, van los del país)`);
for (const f of cl.festivos) console.log(`  ${f.fecha} ${diaSemana(f.fecha).padEnd(9)} ${f.ambito.padEnd(8)} ${f.nombre}`);

console.log(fallos === 0 ? '\nEntre semana coincide con el calendario oficial en 2026 y 2027.' : `\n${fallos} diferencias entre semana.`);
process.exit(fallos === 0 ? 0 : 1);
