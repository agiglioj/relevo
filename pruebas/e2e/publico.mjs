// Hospital público (demo-publico.sql): cada médico pide sus guardias del mes y cambia su reducción
// de jornada; pide un día de reducción; la jefa corrige lo que pide alguien, pide la propuesta de
// enero, añade módulos de tarde con un clic (el cuarto del mes pide motivo) y mira la cuenta del
// mes y el reparto. Base demo recién preparada.
import { execFileSync } from 'node:child_process';
import { BASE, captura, cerrar, entrar, ok, persona, resumen } from './comun.mjs';

const consulta = (sql) => execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-d', 'demo', '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-c', sql]).toString().trim();
const UNIDAD = `(select n.id from nodos n join entidades e on e.id = n.entidad_id where e.nombre = 'Hospital Público de Prueba' and n.nombre = 'Medicina Intensiva')`;

const medico = await persona();
const jefa = await persona();
try {
  // ---------- Lidia, médica con reducción del 20 % todo el año ----------
  let page = medico.page;
  await entrar(page, 'fiol@publico.test');
  await page.goto(`${BASE}/mas`, { waitUntil: 'networkidle' });
  ok(await page.getByRole('link', { name: /Guardias del mes/ }).isVisible(), 'en un hospital público, Más trae «Guardias del mes»');
  ok(!(await page.getByRole('link', { name: /Cuenta del mes/ }).isVisible()), 'y la cuenta del mes es solo para quien gestiona');

  await page.goto(`${BASE}/guardias?mes=2027-02`, { waitUntil: 'networkidle' });
  ok(await page.getByText('Todavía no has pedido nada para febrero').isVisible(), 'sin petición, avisa de que la propuesta no le pone guardias');
  const mas = (que) => page.getByRole('group', { name: `${que} de guardias en febrero` }).getByRole('button', { name: 'Una guardia más' });
  for (let i = 0; i < 4; i++) await mas('Mínimo').click();
  await mas('Máximo').click();
  ok((await page.getByRole('group', { name: 'Máximo de guardias en febrero' }).getByRole('spinbutton').inputValue()) === '5', 'subir el mínimo arrastra el máximo, que nunca queda por debajo');
  await page.getByText('Anual', { exact: true }).click();
  ok(await page.getByText('Lo mismo cada mes de 2027; cada mes se puede cambiar después.').isVisible(), 'anual: lo mismo cada mes del año, que aún no ha empezado');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Guardado: de 4 a 5 guardias cada mes de 2027.').waitFor();
  await page.getByText('Ahora: de 4 a 5 guardias cada mes de 2027.').waitFor();
  ok(true, 'pide de 4 a 5 guardias cada mes de 2027');
  ok(consulta(`select count(*) || '/' || min(guardias_min) || '-' || max(guardias_max) from peticiones p join personas x on x.id = p.persona_id where x.nombre = 'Lidia' and x.apellidos = 'Fiol' and ejercicio = 2027`) === '12/4-5',
    'quedan los doce meses pedidos');

  ok(await page.getByText('20 % para todo 2027', { exact: true }).isVisible(), 've su reducción anual');
  await page.getByRole('button', { name: 'Cambiar la reducción' }).click();
  await page.getByLabel('Porcentaje de reducción').fill('30');
  await page.getByText('Mensual', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Guardar' }).last().click();
  await page.getByText('Guardado: reducción del 30 % en febrero.').waitFor();
  await page.getByText('20 % de marzo a diciembre de 2027').waitFor();
  ok(
    (await page.getByText('20 % en enero de 2027').isVisible()) && (await page.getByText('30 % en febrero de 2027').isVisible()),
    'mensual en febrero parte la anual: enero y de marzo a diciembre siguen al 20 %',
  );
  await page.getByRole('button', { name: 'Cambiar la reducción' }).click();
  await page.getByLabel('Porcentaje de reducción').fill('20');
  await page.getByText('Anual', { exact: true }).last().click();
  await page.getByRole('button', { name: 'Guardar' }).last().click();
  await page.getByText('Guardado: reducción del 20 % para todo 2027.').waitFor();
  await page.getByText('30 % en febrero de 2027').waitFor({ state: 'detached' });
  ok(await page.getByText('20 % para todo 2027', { exact: true }).isVisible(), 'y anual la vuelve a dejar igual para todo el año');
  await captura(page, 'publico-guardias-medica');

  await page.goto(`${BASE}/ausencias`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Avisar de una ausencia' }).click();
  const hoja = page.getByRole('dialog');
  await hoja.getByLabel('Qué es').selectOption({ label: 'Día de reducción de jornada' });
  await hoja.getByLabel('Desde').fill('2027-02-05');
  await hoja.getByLabel('Hasta').fill('2027-02-05');
  await hoja.getByRole('button', { name: 'Pedir el día' }).click();
  await page.getByText('Pedido. Te llegará un aviso cuando tu jefe lo resuelva.').waitFor();
  ok(true, 'pide un día de reducción, que espera a la jefa');

  // ---------- Mónica, jefa de servicio que también hace guardias ----------
  page = jefa.page;
  await entrar(page, 'bonet@publico.test');
  await page.goto(`${BASE}/guardias?mes=2027-01`, { waitUntil: 'networkidle' });
  ok(await page.getByText('En enero hacen falta 62 guardias. Las 11 personas que las pidieron suman de 53 a 64. 5 personas no han pedido nada.').isVisible(),
    've lo que pide el equipo frente a lo que hace falta');
  await page.getByRole('button', { name: 'Cambiar lo que pide Pablo Moll' }).click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByRole('group', { name: 'Mínimo de guardias en enero' }).getByRole('button', { name: 'Una guardia más' }).click();
  await dialogo.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Pablo Moll: 5 guardias en enero.').waitFor();
  ok(true, 'la jefa cambia lo que pide alguien del equipo');

  await page.goto(`${BASE}/ausencias`, { waitUntil: 'networkidle' });
  ok((await page.getByText('Día de reducción de jornada').count()) >= 2, 'los días de reducción pendientes salen para aprobar');

  await page.goto(`${BASE}/cuadrante?mes=2027-01`, { waitUntil: 'networkidle' });
  ok(await page.getByText('Para enero piden guardias 11 personas: entre 54 y 64 en total, y hacen falta 62.').isVisible(), 'el cuadrante dice lo pedido frente a lo que hace falta');
  ok(!(await page.getByRole('button', { name: 'Generar propuesta' }).isVisible()), 'y en lugar de generar con secuencias, sugiere la distribución');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Sugerir distribución' }).click();
  await page.getByText(/^Propuesta de enero en borrador: 62 guardias y \d+ mañanas$/).waitFor({ timeout: 90000 });
  ok(true, `la propuesta de enero sale en ${Math.round((Date.now() - t0) / 1000)} s con las 62 guardias`);
  ok(consulta(`select count(*) from turnos t join tipos_turno tt on tt.id = t.tipo_turno_id where t.nodo_id = ${UNIDAD} and tt.guardia and t.origen = 'generador' and t.persona_id is not null`) === '62',
    'y en la base hay 62 guardias en borrador, todas con alguien');
  await captura(page, 'publico-propuesta');

  await page.getByLabel('Día').fill('2027-01-14');
  await page.getByRole('button', { name: 'Añadir un turno este día' }).click();
  await dialogo.getByLabel('Turno').selectOption({ label: 'MOD · Módulo de tarde (15:00–19:00)' });
  await dialogo.getByLabel('Quién').selectOption({ label: 'Rosa Salvà' });
  await dialogo.getByRole('button', { name: 'Añadir' }).click();
  await page.getByText('MOD del jueves 14 de enero para Rosa Salvà, en borrador hasta que publiques.').first().waitFor();
  ok(true, 'un módulo de tarde se añade con un clic');
  await page.getByLabel('Día').fill('2027-01-20');
  await page.getByRole('button', { name: 'Añadir un turno este día' }).click();
  await dialogo.getByLabel('Turno').selectOption({ label: 'MOD · Módulo de tarde (15:00–19:00)' });
  await dialogo.getByLabel('Quién').selectOption({ label: 'Rosa Salvà' });
  await dialogo.getByRole('button', { name: 'Añadir' }).click();
  await page.getByText('MOD del miércoles 20 de enero para Rosa Salvà, en borrador hasta que publiques.').first().waitFor();
  ok(true, 'en borrador entra también un cuarto módulo en el mes');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Publicar enero' }).click();
  await dialogo.getByText(/Rosa Salvà: 4 MOD en enero de 2027; el máximo es 3/).waitFor();
  ok(true, 'pero al publicar, el cuarto módulo del mes pide motivo');
  await dialogo.getByLabel('Motivo').fill('Cubre la consulta de Tomeu');
  await dialogo.getByRole('button', { name: 'Publicar igualmente' }).click();
  await page.getByText(/^Publicado: \d+ turnos/).waitFor({ timeout: 60000 });
  ok(consulta(`select count(*) from incumplimientos i join reglas r on r.id = i.regla_id where r.clave = 'maximo_al_mes'`) === '1',
    'y con el motivo se publica: queda registrado un incumplimiento, el del cuarto módulo');

  await page.goto(`${BASE}/cuenta?mes=2027-01`, { waitUntil: 'networkidle' });
  const fila = page.getByRole('row', { name: /Rosa Salvà/ });
  ok((await fila.getByRole('cell').nth(6).innerText()).trim() === '4', 'la cuenta del mes lleva sus cuatro módulos');
  ok(!(await page.getByText('Con días sin justificar').isVisible()), 'con la propuesta, nadie queda con días laborables sin justificar');
  ok(await page.getByRole('heading', { name: 'Reparto de 2027, en enero' }).isVisible(), 'y debajo, el reparto del año');
  await captura(page, 'publico-cuenta');

  await page.goto(`${BASE}/reglas`, { waitUntil: 'networkidle' });
  ok(await page.getByText('MOD: 3 veces al mes como máximo').isVisible(), 'las reglas nuevas se leen en la pantalla de reglas');
  await page.getByRole('region', { name: 'Guardia doble' }).getByRole('button', { name: 'Cambiar' }).click();
  await page.getByRole('form', { name: 'Cambiar la guardia doble' }).getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Guardia doble guardada: vale desde hoy.').waitFor();
  ok(
    consulta(`select bool_and(c.sin_tope) from coberturas c join tipos_turno tt on tt.id = c.tipo_turno_id where c.nodo_id = ${UNIDAD} and tt.ordinario and c.vigente_hasta is null`) === 't',
    'guardar la guardia doble no le quita a la mañana que nadie sobra',
  );
} catch (e) {
  ok(false, `error: ${e.message}`);
  await captura(medico.page, 'publico-error-medica');
  await captura(jefa.page, 'publico-error-jefa');
} finally {
  const errores = [...medico.errores, ...jefa.errores].filter((x) => !/status of 4\d\d/.test(x));
  if (errores.length) console.log('errores de consola:', errores.join(' | '));
  await cerrar();
}
process.exit(resumen() ? 1 : 0);
