// Propuesta del mes desde el cuadrante: generarla, asignar un «Sin cubrir», eliminarla, volver a
// generarla y, ya validado el mes, que los botones desaparezcan. Base demo recién preparada: seis
// personas siguen una diagonal de seis días (M6 la víspera y G24), nadie hace el D12.
import { execFileSync } from 'node:child_process';
import { BASE, captura, cerrar, entrar, ok, persona, resumen } from './comun.mjs';

const sql = `
with u as (
  select distinct k.nodo_id, k.estamento_id, n.entidad_id from contratos k join nodos n on n.id = k.nodo_id where n.nombre = 'UCI'),
c as (
  insert into ciclos (entidad_id, nodo_id, estamento_id, nombre)
  select u.entidad_id, u.nodo_id, u.estamento_id, 'Diagonal de prueba' from u returning id, entidad_id, nodo_id, estamento_id),
pa as (
  insert into pasos (entidad_id, ciclo_id, orden, tipo_turno_id)
  select c.entidad_id, c.id, o, case o when 0 then (select id from tipos_turno where sigla = 'M6') when 1 then (select id from tipos_turno where sigla = 'G24') end
  from c cross join generate_series(0, 5) o returning 1)
insert into rotaciones (entidad_id, persona_id, ciclo_id, nodo_id, estamento_id, ancla, desde)
select c.entidad_id, p.id, c.id, c.nodo_id, c.estamento_id, date '2027-01-01' + (row_number() over (order by p.nombre))::int - 1, date '2027-01-01'
from c cross join personas p where p.nombre in ('Aina', 'Biel', 'Carme', 'Joan', 'Laura', 'Neus') and (select count(*) from pa) = 6;
select case when (select count(*) from rotaciones) = 6 then 'semilla ok' else 'SIN SEMILLA' end;`;
const semilla = execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-d', 'demo', '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-c', sql]).toString().trim();
if (semilla !== 'semilla ok') throw new Error(`La semilla no entró: ${semilla}`);

const { page, errores } = await persona();
const linea = (re) => page.getByRole('button', { name: re });
const hoja = page.getByRole('dialog');
const sinCubrir = () => linea(/de enero: sin cubrir\. Abrir/).count();
try {
  await entrar(page, 'serra@demo.test');
  await page.goto(`${BASE}/cuadrante?mes=2027-01`, { waitUntil: 'networkidle' });
  ok(await page.getByRole('button', { name: 'Generar propuesta' }).isVisible(), 'el mes sin validar trae «Generar propuesta»');
  ok(!(await page.getByRole('button', { name: 'Eliminar propuesta' }).isVisible()), 'y no «Eliminar» mientras no hay turnos');

  await page.getByRole('button', { name: 'Generar propuesta' }).click();
  await page.getByText(/^Propuesta de enero: \d+ turnos en borrador y \d+ sin cubrir/).waitFor();
  await linea(/de enero: sin cubrir\. Abrir/).first().waitFor();
  await linea(/^Guardia 24 h del lunes 4 de enero: Ferrer\. Abrir/).waitFor();
  const n1 = await sinCubrir();
  ok(n1 > 0, `la propuesta deja ${n1} puestos «Sin cubrir» en el calendario`);
  ok(await linea(/^Día 12 h del lunes 4 de enero: sin cubrir\. Abrir/).isVisible(), 'entre ellos el D12 del lunes 4, que no hace nadie');
  ok(await linea(/^Mañana 6 h del lunes 4 de enero: Mas\. Abrir/).isVisible(), 'la guardia y la preguardia del lunes 4 salen de la diagonal');
  await captura(page, 'propuesta-generada');

  await linea(/^Día 12 h del lunes 4 de enero: sin cubrir\. Abrir/).click();
  await hoja.waitFor();
  await hoja.getByRole('button', { name: /Ponerle a alguien/ }).click();
  await hoja.getByLabel(/Para quién/).selectOption({ label: 'Laura Roig' });
  await hoja.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('D12 del lunes 4 de enero: pasa a Laura Roig.').first().waitFor();
  await hoja.waitFor({ state: 'detached' });
  await linea(/^Día 12 h del lunes 4 de enero: Roig\. Abrir/).waitFor();
  ok(true, 'un «Sin cubrir» se asigna con un clic');
  ok((await sinCubrir()) === n1 - 1, 'y queda uno menos sin cubrir');

  await page.getByRole('button', { name: 'Eliminar propuesta' }).click();
  await hoja.waitFor();
  ok(await hoja.getByText(/también los publicados\. No se avisa a nadie/).isVisible(), 'antes de eliminar, dice lo que sale y que no avisa a nadie');
  await hoja.getByRole('button', { name: 'Eliminar propuesta' }).click();
  await page.getByText(/^Propuesta de enero eliminada: salen \d+ turnos del cuadrante/).waitFor();
  await linea(/de enero: .*Abrir/).first().waitFor({ state: 'detached' });
  ok((await linea(/de enero: .*Abrir/).count()) === 0, 'eliminarla deja enero vacío');

  await page.getByRole('button', { name: 'Generar propuesta' }).click();
  await page.getByText(/^Propuesta de enero: \d+ turnos en borrador/).waitFor();
  await linea(/^Día 12 h del lunes 4 de enero: sin cubrir\. Abrir/).waitFor();
  ok((await sinCubrir()) === n1, 'y se genera de nuevo igual, con el D12 del lunes 4 otra vez sin cubrir');

  await page.getByRole('button', { name: 'Publicar enero' }).click();
  await page.getByText(/^Publicado: \d+ turnos/).waitFor();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Validar enero' }).click();
  await page.getByText('Enero está validado').waitFor();
  await page.waitForLoadState('networkidle');
  ok(!(await page.getByRole('button', { name: 'Generar propuesta' }).isVisible()) && !(await page.getByRole('button', { name: 'Eliminar propuesta' }).isVisible()),
    'validado el mes, ya no se genera ni se elimina');
  await captura(page, 'propuesta-validada');
} catch (e) {
  ok(false, `error: ${e.message}`);
  await captura(page, 'propuesta-error');
} finally {
  if (errores.length) console.log('errores de consola:', errores.join(' | '));
  await cerrar();
}
process.exit(resumen() ? 1 : 0);
