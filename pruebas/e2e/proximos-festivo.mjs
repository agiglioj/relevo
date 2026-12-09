// Próximos turnos: «festivo» solo en los festivos, no en cualquier fin de semana, también
// en los del mes siguiente. Turnos sembrados para Ana: 25 dic (festivo propuesto), 19 dic
// (sábado), 26 dic (San Esteban), 27 dic (domingo), 6 ene (Reyes) y 9 ene (sábado).
import { execFileSync } from 'node:child_process';
import { captura, cerrar, entrar, persona } from './comun.mjs';

execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-d', 'demo', '-v', 'ON_ERROR_STOP=1', '-q', '-c', `
delete from turnos where persona_id = (select id from personas where nombre = 'Ana');
insert into turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, persona_publicada_id, inicio, fin, estado, origen, publicado_en)
select n.entidad_id, n.id, k.estamento_id, tt.id, k.persona_id, k.persona_id,
       (x.dia + tt.inicio_local) at time zone n.zona_horaria, (x.dia + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone n.zona_horaria,
       'publicado', 'manual', now()
from (values (date '2026-12-25', 'M6'), (date '2026-12-19', 'G24'), (date '2026-12-26', 'M6'),
             (date '2026-12-27', 'G24'), (date '2027-01-06', 'M6'), (date '2027-01-09', 'M6')) x(dia, sigla)
join tipos_turno tt on tt.sigla = x.sigla
join contratos k on k.persona_id = (select id from personas where nombre = 'Ana')
join nodos n on n.id = k.nodo_id;`]);

const esperado = new Map([
  ['25 de diciembre', true],
  ['19 de diciembre', false],
  ['26 de diciembre', true],
  ['27 de diciembre', false],
  ['6 de enero', true],
  ['9 de enero', false],
]);

const { page, errores } = await persona();
let fallos = 0;
try {
  await entrar(page, 'vidal@demo.test', 'Residente');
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
