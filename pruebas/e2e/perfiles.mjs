// Perfiles: quien tiene más de uno elige al entrar y cambia con el botón de la cabecera; cada
// perfil enseña lo suyo (como residente no se gestiona nada) y una cookie que no vale no da nada.
// Base demo recién preparada: Vidal administra Relevo y hace guardias; Serra es la jefa de la UCI.
import { execFileSync } from 'node:child_process';
import { BASE, captura, cerrar, elegirPerfil, entrar, ok, persona, resumen } from './comun.mjs';

const psql = (sql) =>
  execFileSync('psql', ['-h', '/tmp', '-U', 'postgres', '-d', 'demo', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', sql], { encoding: 'utf8' }).trim();
const ruta = (page) => new URL(page.url()).pathname;
const [nodo, estamento] = psql(`select k.nodo_id || '|' || k.estamento_id from contratos k join correos c on c.persona_id = k.persona_id where c.correo = 'serra@demo.test'`).split('|');

// Vidal: dos perfiles. Al entrar elige.
const vidal = await persona(true);
await entrar(vidal.page, 'vidal@demo.test', 'Residente');
await vidal.page.goto(`${BASE}/perfil`);
const opciones = await vidal.page.getByRole('button', { name: /UCI/ }).allInnerTexts();
ok(opciones.length === 2 && /^Administración/.test(opciones[0]) && /^Residente/.test(opciones[1]),
  'Vidal ve sus dos perfiles: la administración y su trabajo de residente', opciones);
ok((await vidal.page.getByText('Ahora').count()) === 1, 'y cuál tiene puesto ahora');
await captura(vidal.page, '40-perfil-elegir', false);
await elegirPerfil(vidal.page, 'Residente');
ok(ruta(vidal.page) === '/mi-horario', 'como residente entra a su horario', vidal.page.url());
const boton = vidal.page.getByRole('link', { name: /Perfil: Residente/ });
ok((await boton.count()) === 1, 'la cabecera tiene el botón de perfil con el que tiene puesto');
await captura(vidal.page, '41-perfil-residente', false);
await vidal.page.goto(`${BASE}/mas`);
ok((await vidal.page.getByText('Equipo y horas').count()) === 0, 'como residente no gestiona el equipo');
ok((await vidal.page.getByText('Piezas del diseño').count()) === 0, 'ni ve lo de la administración');

await vidal.page.getByRole('link', { name: /Perfil: Residente/ }).click();
await vidal.page.waitForURL((u) => u.pathname === '/perfil');
await elegirPerfil(vidal.page, 'Administración');
ok(ruta(vidal.page) === '/cuadrante', 'con la administración entra al cuadrante', vidal.page.url());
await vidal.page.goto(`${BASE}/mas`);
ok((await vidal.page.getByText('Equipo y horas').count()) === 1, 'y ahora gestiona el equipo');
ok((await vidal.page.getByText('Piezas del diseño').count()) === 1, 'y ve lo de la administración');
await vidal.page.reload();
ok((await vidal.page.getByRole('link', { name: /Perfil: Administración/ }).count()) === 1, 'el perfil se mantiene al volver a cargar');
await captura(vidal.page, '42-perfil-administracion', false);

// Al salir se olvida: al volver a entrar, elige otra vez.
await vidal.page.getByRole('button', { name: 'Salir' }).click();
await vidal.page.waitForURL((u) => u.pathname === '/entrar');
ok(!(await vidal.ctx.cookies()).some((c) => c.name === 'relevo-perfil'), 'al salir se borra el perfil de este dispositivo');
await entrar(vidal.page, 'vidal@demo.test', 'Administración');
ok(ruta(vidal.page) === '/cuadrante', 'al volver a entrar pregunta de nuevo con cuál', vidal.page.url());

// Serra: un solo perfil. Entra sin elegir y sin botón de perfil.
const serra = await persona();
await entrar(serra.page, 'serra@demo.test');
ok(ruta(serra.page) === '/mi-horario', 'con un solo perfil se entra directo', serra.page.url());
ok((await serra.page.getByRole('link', { name: /^Perfil:/ }).count()) === 0, 'y no hay botón de perfil');
await serra.page.goto(`${BASE}/mas`);
ok((await serra.page.getByText('Equipo y horas').count()) === 1, 'la jefa gestiona su equipo');

// Una cookie de perfil que no es suyo no le da nada: vuelve a elegir entre los suyos.
await serra.ctx.addCookies([{ name: 'relevo-perfil', value: `admin|${nodo}|${estamento}`, url: BASE }]);
await serra.page.goto(`${BASE}/mas`);
ok(ruta(serra.page) === '/perfil', 'con una cookie de un perfil que no tiene, vuelve al selector', serra.page.url());
const suyas = await serra.page.getByRole('button', { name: /UCI/ }).allInnerTexts();
ok(suyas.length === 1 && /^Jefe de servicio/.test(suyas[0]), 'donde solo ve el suyo', suyas);
await elegirPerfil(serra.page, 'Jefe de servicio');
await serra.page.goto(`${BASE}/mas`);
ok((await serra.page.getByText('Piezas del diseño').count()) === 0 && (await serra.page.getByText('Equipo y horas').count()) === 1,
  'y sigue siendo la jefa, sin la administración');

for (const [quien, p] of [['Vidal', vidal], ['Serra', serra]]) {
  ok(p.errores.length === 0, `sin errores en el navegador (${quien})`, p.errores);
}
await cerrar();
process.exit(resumen() ? 1 : 0);
