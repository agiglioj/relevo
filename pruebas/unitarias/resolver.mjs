// Deja correr con node --experimental-strip-types los módulos de src, que importan sin extensión
// («./fechas») o con el alias de tsconfig («@/lib/fechas»), como los resuelve Next.
import { pathToFileURL } from 'node:url';
import { resolve as unir } from 'node:path';

const SRC = unir(import.meta.dirname, '..', '..', 'src');

export async function resolve(especificador, contexto, siguiente) {
  const nombre = especificador.startsWith('@/') ? pathToFileURL(unir(SRC, especificador.slice(2))).href : especificador;
  try {
    return await siguiente(nombre, contexto);
  } catch (error) {
    if (!/^(\.|\/|file:)/.test(nombre)) throw error;
    for (const ext of ['.ts', '/index.ts']) {
      try {
        return await siguiente(nombre + ext, contexto);
      } catch {
        // la siguiente extensión
      }
    }
    throw error;
  }
}
