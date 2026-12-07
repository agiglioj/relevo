// Genera tokens.css desde replica/tokens.json. Uso: node scripts/tokens.mjs ../replica/tokens.json
// Escribe dos copias iguales: src/estilos/tokens.css (la que usa la app) y tokens.css junto al JSON
// (la de la carpeta replica). Ninguna se edita a mano: se cambia el JSON y se vuelve a correr.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origen = resolve(process.argv[2] ?? join(raiz, '..', 'replica', 'tokens.json'));
const t = JSON.parse(readFileSync(origen, 'utf8'));

const rem = (px) => `${+(px / 16).toFixed(4)}rem`;

function variablesDeColor(color) {
  const v = [];
  for (const [clave, valor] of Object.entries(color)) {
    if (clave === 'oscuro' || clave.startsWith('_')) continue;
    if (clave === 'turno') {
      for (const [nombre, par] of Object.entries(valor)) {
        v.push(`--turno-${nombre}-bg: ${par.bg};`, `--turno-${nombre}-texto: ${par.texto};`);
      }
      continue;
    }
    if (clave === 'planilla') {
      // La hoja de la planilla va sobre papel en los dos modos: solo se define en claro.
      for (const [nombre, hex] of Object.entries(valor)) v.push(`--planilla-${nombre}: ${hex};`);
      continue;
    }
    v.push(`--color-${clave}: ${valor};`);
  }
  return v;
}

function variablesFijas() {
  const v = [];
  v.push(`--font-sans: ${t.font.sans};`, `--font-mono: ${t.font.mono};`);
  for (const [nombre, e] of Object.entries(t.type)) {
    v.push(`--text-${nombre}: ${rem(e.size)};`, `--leading-${nombre}: ${rem(e.line)};`, `--weight-${nombre}: ${e.weight};`);
  }
  t.space.forEach((px, i) => v.push(`--space-${i}: ${px}px;`));
  for (const [nombre, px] of Object.entries(t.radius)) v.push(`--radius-${nombre}: ${px}px;`);
  for (const [nombre, px] of Object.entries(t.size)) v.push(`--size-${nombre}: ${px}px;`);
  for (const [nombre, valor] of Object.entries(t.shadow)) if (nombre !== 'oscuro') v.push(`--shadow-${nombre}: ${valor};`);
  for (const [nombre, valor] of Object.entries(t.motion)) v.push(`--motion-${nombre}: ${valor};`);
  return v;
}

const oscuras = [
  ...variablesDeColor(t.color.oscuro),
  ...Object.entries(t.shadow.oscuro ?? {}).map(([n, valor]) => `--shadow-${n}: ${valor};`),
];

const bloque = (selector, lineas, sangria = '') =>
  `${sangria}${selector} {\n${lineas.map((l) => `${sangria}  ${l}`).join('\n')}\n${sangria}}`;

const css = [
  '/* Tokens de Relevo. Generado desde replica/tokens.json con relevo/scripts/tokens.mjs: no se edita a mano. */',
  '/* Modo: sigue al sistema; data-tema="claro" u "oscuro" en <html> o en un contenedor lo fija. */',
  '',
  bloque(':root,\n[data-tema="claro"]', ['color-scheme: light;', ...variablesDeColor(t.color), ...variablesFijas()]),
  '',
  '@media (prefers-color-scheme: dark) {',
  bloque(':root:not([data-tema="claro"])', ['color-scheme: dark;', ...oscuras], '  '),
  '}',
  '',
  bloque('[data-tema="oscuro"]', ['color-scheme: dark;', ...oscuras]),
  '',
  '@media (prefers-reduced-motion: reduce) {',
  bloque(':root', ['--motion-fast: 0ms;', '--motion-base: 0ms;'], '  '),
  '}',
  '',
].join('\n');

const destinos = [join(raiz, 'src', 'estilos', 'tokens.css'), join(dirname(origen), 'tokens.css')];
for (const destino of destinos) {
  mkdirSync(dirname(destino), { recursive: true });
  writeFileSync(destino, css);
  console.log('escrito', destino);
}
