// Iconos de la app instalada (PWA): un cuadrado con el azul de Relevo y las dos flechas de
// ida y vuelta del relevo (trazado de Lucide, licencia ISC). Uso: node scripts/iconos.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const sharp = require(process.env.SHARP ?? '/opt/npm-tools/node_modules/sharp');

const AZUL = '#2B4A80';
const flechas = (x, y, escala) =>
  `<g transform="translate(${x} ${y}) scale(${escala})" fill="none" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></g>`;
const normal = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${AZUL}"/>${flechas(106, 106, 12.5)}</svg>`;
const enmascarable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${AZUL}"/>${flechas(136, 136, 10)}</svg>`;

writeFileSync('src/app/icon.svg', normal);
await sharp(Buffer.from(normal)).resize(192, 192).png().toFile('public/icono-192.png');
await sharp(Buffer.from(normal)).resize(512, 512).png().toFile('public/icono-512.png');
await sharp(Buffer.from(enmascarable)).resize(512, 512).png().toFile('public/icono-enmascarable-512.png');
await sharp(Buffer.from(enmascarable)).resize(180, 180).png().toFile('src/app/apple-icon.png');
console.log('iconos listos');
