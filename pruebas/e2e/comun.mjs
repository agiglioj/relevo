// Ayudas de las pruebas de punta a punta: navegador, entrar con el código y capturas.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
export const { chromium, devices } = require(process.env.PLAYWRIGHT ?? '/opt/npm-tools/node_modules/playwright');

export const BASE = process.env.APP ?? 'http://localhost:3000';
export const CAPTURAS = process.env.CAPTURAS ?? '/tmp/e2e';
const CODIGOS = process.env.CODIGOS ?? '/tmp/relevo-codigos';

let navegador;
export async function abrir() {
  navegador ??= await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  return navegador;
}
export async function cerrar() {
  await navegador?.close();
}

/** Una persona con su propio navegador (cookies aparte); movil: pantalla de iPhone. */
export async function persona(movil = false) {
  const b = await abrir();
  const ctx = await b.newContext(movil ? { ...devices['iPhone 13'], locale: 'es-ES', timezoneId: 'Europe/Madrid' } : { viewport: { width: 1280, height: 900 }, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/realtime|websocket|favicon/i.test(m.text())) errores.push(m.text());
  });
  return { ctx, page, errores };
}

/** Entra con el código del correo. Con varios perfiles, perfil dice con cuál (el texto con que empieza su botón). */
export async function entrar(page, correo, perfil) {
  const archivo = `${CODIGOS}/${correo}`;
  fs.rmSync(archivo, { force: true });
  await page.goto(`${BASE}/entrar`);
  await page.getByLabel('Tu correo').fill(correo);
  await page.getByRole('button', { name: 'Enviarme el código' }).click();
  await page.getByLabel('Código').waitFor();
  let codigo = '';
  for (let i = 0; i < 50 && !codigo; i++) {
    if (fs.existsSync(archivo)) codigo = fs.readFileSync(archivo, 'utf8').trim();
    else await page.waitForTimeout(100);
  }
  if (!codigo) throw new Error(`No llegó el código de ${correo}`);
  await page.getByLabel('Código').fill(codigo);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/entrar'), { timeout: 15000 });
  if (new URL(page.url()).pathname === '/perfil') {
    if (!perfil) throw new Error(`${correo} tiene varios perfiles: falta decir con cuál entra`);
    await elegirPerfil(page, perfil);
  }
  if (new URL(page.url()).pathname === '/bienvenida') {
    await page.getByRole('button', { name: 'Entendido, entrar' }).click();
    await page.waitForURL((u) => u.pathname === '/mi-horario', { timeout: 15000 });
  }
}

/** En /perfil, elige el perfil cuyo botón empieza por ese texto y espera a salir de ahí. */
export async function elegirPerfil(page, perfil) {
  await page.getByRole('button', { name: new RegExp(`^${perfil}`) }).first().click();
  await page.waitForURL((u) => u.pathname !== '/perfil', { timeout: 15000 });
}

export async function captura(page, nombre, completa = true) {
  const ruta = `${CAPTURAS}/${nombre}.png`;
  await page.screenshot({ path: ruta, fullPage: completa });
  return ruta;
}

let oks = 0;
let fallos = 0;
export function ok(cond, msg, detalle) {
  if (cond) {
    oks++;
    console.log(`ok  ${msg}`);
  } else {
    fallos++;
    console.log(`FALLA  ${msg}`);
    if (detalle !== undefined) console.log(detalle);
  }
}
export function resumen() {
  console.log(`\n${oks} ok, ${fallos} fallos`);
  return fallos;
}
