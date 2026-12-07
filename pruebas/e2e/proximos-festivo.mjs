// Próximos turnos: «festivo» solo en los festivos, no en cualquier fin de semana, también
// en los del mes siguiente. Turnos sembrados para Ana: 8 dic (festivo propuesto), 19 dic
// (sábado), 26 dic (San Esteban), 27 dic (domingo), 6 ene (Reyes) y 9 ene (sábado).
import { captura, cerrar, entrar, persona } from './comun.mjs';

const esperado = new Map([
  ['8 de diciembre', true],
  ['19 de diciembre', false],
  ['26 de diciembre', true],
  ['27 de diciembre', false],
  ['6 de enero', true],
  ['9 de enero', false],
]);

const { page, errores } = await persona();
let fallos = 0;
try {
  await entrar(page, 'vidal@demo.test');
  await page.goto('http://localhost:3000/mi-horario', { waitUntil: 'networkidle' });
  const tarjetas = await page.locator('section[aria-labelledby="proximos"] li').allInnerTexts();
  console.log(`${tarjetas.length} tarjetas`);
  for (const [dia, festivo] of esperado) {
    const t = tarjetas.find((x) => x.includes(dia));
    if (!t) {
      console.log(`FALTA ${dia}`);
      fallos++;
      continue;
    }
    const tiene = /·\s*festivo/i.test(t);
    const ok = tiene === festivo;
    if (!ok) fallos++;
    console.log(`${ok ? 'ok' : 'MAL'}  ${dia}: ${tiene ? 'festivo' : 'sin marca'}`);
  }
  await captura(page, 'proximos-festivo');
} catch (e) {
  console.log('ERROR', e.message);
  fallos++;
} finally {
  if (errores.length) console.log('errores de consola:', errores.join(' | '));
  await cerrar();
}
console.log(fallos ? `${fallos} fallos` : 'todo bien');
process.exit(fallos ? 1 : 0);
