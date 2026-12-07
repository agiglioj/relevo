// Paso 2: en el móvil, Coll ve su mes y propone una permuta a Roig; Roig la acepta, la jefa la
// aprueba y el cuadrante cambia. Después, las horas hechas y el calendario suscrito.
import { execSync } from 'node:child_process';
import { BASE, captura, cerrar, entrar, ok, persona, resumen } from './comun.mjs';

const coll = await persona(true);
await entrar(coll.page, 'coll@demo.test');
await coll.page.goto(`${BASE}/mi-horario?mes=2026-12`);
await captura(coll.page, '10-movil-mi-horario');
const proximos = await coll.page.getByText('Próximos turnos').isVisible();
ok(proximos, 'Coll ve su mes y sus próximos turnos en el móvil');
await coll.page.goto(`${BASE}/cuadrante?mes=2026-12`);
await captura(coll.page, '11-movil-cuadrante');
ok((await coll.page.getByText('Tentativo').count()) > 0, 'el equipo ve diciembre como tentativo');
ok((await coll.page.getByRole('button', { name: /Publicar/ }).count()) === 0, 'y no ve los botones de quien gestiona');

// Permuta: el primer turno de Coll por delante, por el primero de Roig.
await coll.page.goto(`${BASE}/solicitudes/nueva`);
const mio = coll.page.getByLabel('Tu turno');
await mio.selectOption({ index: 1 });
const suyo = coll.page.getByLabel('Lo cambias por');
const valorRoig = await suyo.locator('optgroup[label="Laura Roig"] option').first().getAttribute('value');
await suyo.selectOption(valorRoig);
await coll.page.getByLabel('Mensaje (opcional)').fill('Tengo un curso ese día.');
await captura(coll.page, '12-movil-permuta');
await coll.page.getByRole('button', { name: 'Proponer permuta' }).click();
await coll.page.waitForURL(/\/solicitudes\?enviada=1/, { timeout: 15000 });
ok(await coll.page.getByText('Enviada. Te avisamos cuando responda.').isVisible(), 'Coll envía la permuta');
await captura(coll.page, '13-movil-enviada');

const roig = await persona(true);
await entrar(roig.page, 'roig@demo.test');
await roig.page.goto(`${BASE}/solicitudes`);
await roig.page.getByRole('heading', { name: 'Te toca' }).waitFor();
await captura(roig.page, '14-movil-roig-recibe');
await roig.page.getByRole('button', { name: 'Aceptar' }).first().click();
await roig.page.getByText(/Aceptada\. Ahora la tiene que aprobar el jefe\.|Hecho/).waitFor({ timeout: 15000 });
ok(true, 'Roig acepta la permuta');

const serra = await persona();
await entrar(serra.page, 'serra@demo.test');
await serra.page.goto(`${BASE}/solicitudes`);
await serra.page.getByRole('heading', { name: 'Te toca' }).waitFor();
await captura(serra.page, '15-jefa-aprueba');
await serra.page.getByRole('button', { name: 'Aprobar' }).first().click();
await serra.page.getByText(/Hecho: el cambio queda aplicado/).waitFor({ timeout: 15000 });
ok(true, 'la jefa aprueba y el cambio se aplica');
const cambio = execSync(
  `psql -h /tmp -U postgres -d demo -Atc "select count(*) from turnos where origen = 'permuta' and estado = 'publicado'"`,
).toString().trim();
ok(cambio === '2', 'en la base quedan los dos turnos de la permuta, publicados', cambio);

// Las horas: la tarea periódica marca como hechos los turnos ya pasados.
execSync(`psql -h /tmp -U postgres -d demo -Atc "select public.tareas_periodicas()"`);
await coll.page.goto(`${BASE}/mi-horario?mes=2026-12`);
await coll.page.waitForLoadState('networkidle');
const horas = await coll.page.getByText('Realizadas', { exact: true }).count();
ok(horas === 1, 'las horas hechas de diciembre aparecen en Mi horario', horas);
await captura(coll.page, '16-movil-horas');

// Calendario suscrito.
await coll.page.goto(`${BASE}/calendario`);
await coll.page.getByRole('button', { name: 'Crear mi enlace' }).click();
const campo = coll.page.locator('input[readonly], input[value*="/api/calendario/"]').first();
await campo.waitFor({ timeout: 10000 });
const url = await campo.inputValue();
const ics = await (await coll.page.request.get(url)).text();
const eventos = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
ok(/^BEGIN:VCALENDAR/.test(ics) && eventos > 0, 'el enlace del calendario trae los turnos de Coll', eventos);
await captura(coll.page, '17-movil-calendario');

await coll.page.goto(`${BASE}/avisos`);
ok((await coll.page.getByText(/Cambio aprobado|Cuadrante publicado/).count()) > 0, 'a Coll le llegan los avisos del cuadrante y de su permuta');
await captura(coll.page, '18-movil-avisos');

for (const [quien, p] of [['Coll', coll], ['Roig', roig], ['la jefa', serra]]) ok(p.errores.length === 0, `sin errores en el navegador de ${quien}`, p.errores);
await cerrar();
process.exit(resumen() ? 1 : 0);
