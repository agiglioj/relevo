// Paso 1: la jefa entra la primera vez, importa la planilla ficticia y publica diciembre y enero.
import { BASE, captura, cerrar, entrar, ok, persona, resumen } from './comun.mjs';

const { page, errores } = await persona();
await entrar(page, 'serra@demo.test');
ok(new URL(page.url()).pathname === '/mi-horario', 'la jefa entra con su código y acepta la privacidad la primera vez');
await captura(page, '01-mi-horario-vacio');

await page.goto(`${BASE}/cuadrante/importar`);
await page.locator('input[type=file]').setInputFiles('/tmp/planilla-demo.xlsx');
await page.getByText('Cada nombre de la planilla con su persona en Relevo').waitFor({ timeout: 20000 });
await captura(page, '02-importar-personas');
const coinciden = await page.getByText('Coincide', { exact: true }).count();
ok(coinciden === 11, 'las once personas de la planilla coinciden por su apellido', coinciden);
await page.getByRole('button', { name: 'Seguir' }).click();
await page.getByText(/días nuevos/).first().waitFor({ timeout: 20000 });
await captura(page, '03-importar-revision');
await page.getByRole('button', { name: 'Seguir' }).click();
await page.getByRole('button', { name: 'Importar', exact: true }).waitFor();
await captura(page, '04-importar-resumen');
await page.getByRole('button', { name: 'Importar', exact: true }).click();
await page.getByText('Planilla importada').waitFor({ timeout: 30000 });
const textoResultado = await page.locator('[role=status], section').first().innerText();
ok(/Entraron \d+ turnos en 62 días/.test(textoResultado), 'entran los turnos de los 62 días', textoResultado.slice(0, 300));
await captura(page, '05-importada');

await page.getByRole('link', { name: 'Ver el cuadrante y publicar' }).click();
await page.waitForURL(/\/cuadrante\?mes=2026-12/);
await page.getByRole('button', { name: 'Publicar diciembre' }).click();
const publicado = page.getByText(/Publicado: \d+ turnos/);
const demas = page.getByText('Hay personas de más');
await Promise.race([publicado.waitFor({ timeout: 20000 }), demas.waitFor({ timeout: 20000 })]);
ok(await publicado.isVisible(), 'diciembre se publica sin personas de más', await page.locator('main').innerText().then((t) => t.slice(0, 600)));
await captura(page, '06-cuadrante-diciembre');
await page.goto(`${BASE}/cuadrante?mes=2027-01`);
await page.getByRole('button', { name: 'Publicar enero' }).click();
await page.getByText(/Publicado: \d+ turnos/).waitFor({ timeout: 20000 });
ok(true, 'enero también se publica');

const descarga = await page.request.get(`${BASE}/api/planilla?mes=2026-12&hasta=2027-01`);
ok(descarga.status() === 200 && /spreadsheetml/.test(descarga.headers()['content-type'] ?? ''), 'el calendario de diciembre y enero se descarga en Excel', descarga.status());
const cuerpo = await descarga.body();
const { writeFileSync } = await import('node:fs');
writeFileSync('/tmp/e2e/calendario.xlsx', cuerpo);
ok(errores.length === 0, 'sin errores en la consola del navegador', errores);
await cerrar();
process.exit(resumen() ? 1 : 0);
