// Las puertas: un correo que nadie dio de alta no crea cuenta, y quien entra sin contrato vigente
// acaba en /sin-unidad aunque pida una página de la app directamente. Base demo recién preparada.
import { execFileSync } from 'node:child_process';
import { BASE, captura, cerrar, entrar, ok, persona, resumen } from './comun.mjs';

const psql = (sql) =>
  execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-d', 'demo', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', sql], { encoding: 'utf8' }).trim();

// Una persona dada de alta con su correo, pero sin contrato en ninguna unidad.
psql(`
with p as (
  insert into personas (entidad_id, nombre, apellidos)
  select entidad_id, 'Sin', 'Contrato' from nodos where nombre = 'UCI' limit 1 returning id, entidad_id)
insert into correos (entidad_id, persona_id, correo) select entidad_id, id, 'sincontrato@demo.test' from p;`);

const desconocido = await persona();
await desconocido.page.goto(`${BASE}/entrar`);
await desconocido.page.getByLabel('Tu correo').fill('nadie@otro.test');
await desconocido.page.getByRole('button', { name: 'Enviarme el código' }).click();
await desconocido.page.getByText('no está dado de alta en Relevo').waitFor({ timeout: 10000 });
await captura(desconocido.page, '30-correo-sin-alta', false);
ok(true, 'un correo que nadie dio de alta recibe un aviso claro');
ok(psql(`select count(*) from auth.users where email = 'nadie@otro.test'`) === '0', 'y no se crea su cuenta');

const sinContrato = await persona();
await entrar(sinContrato.page, 'sincontrato@demo.test');
ok(new URL(sinContrato.page.url()).pathname === '/sin-unidad', 'quien no tiene contrato vigente llega a /sin-unidad', sinContrato.page.url());
await sinContrato.page.getByText('no tienes un contrato vigente').waitFor();
await captura(sinContrato.page, '31-sin-unidad', false);
await sinContrato.page.goto(`${BASE}/cuadrante`);
ok(new URL(sinContrato.page.url()).pathname === '/sin-unidad', 'y si pide el cuadrante directamente, también', sinContrato.page.url());

const jefa = await persona();
await entrar(jefa.page, 'serra@demo.test');
await jefa.page.goto(`${BASE}/sin-unidad`);
ok(new URL(jefa.page.url()).pathname === '/mi-horario', 'quien sí tiene unidad no se queda en /sin-unidad', jefa.page.url());

for (const [quien, p] of [['desconocido', desconocido], ['sin contrato', sinContrato], ['jefa', jefa]]) {
  const errores = p.errores.filter((e) => !/status of 403/.test(e));
  ok(errores.length === 0, `sin errores en el navegador (${quien})`, errores);
}
await cerrar();
process.exit(resumen() ? 1 : 0);
