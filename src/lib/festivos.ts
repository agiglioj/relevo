// Festivos del calendario público para un lugar y un año, con date-holidays.
// Los usa scripts/festivos.mts, que los compara con los calendarios oficiales y, en
// modo json, saca la lista que se guarda con proponer_festivos (solo con la clave de
// servicio): todavía no hay ruta ni tarea que los traiga sola. La página de festivos
// toma de aquí el nombre de la región y la fuente. Los datos de date-holidays son
// CC BY-SA 4.0 (ver LICENCIAS.md); el código, ISC.
//
// Lo que no trae: los festivos locales de cada municipio (en Palma, el 20 de enero
// y el 24 de junio). Esos los añade a mano quien revisa los festivos.

import Holidays from 'date-holidays';

export type Ambito = 'nacional' | 'regional';

export interface FestivoPublico {
  /** Día local, AAAA-MM-DD. */
  fecha: string;
  nombre: string;
  ambito: Ambito;
}

export interface FestivosDelAnio {
  festivos: FestivoPublico[];
  /** La biblioteca conoce la región pedida. Si no, van solo los del país. */
  regionConocida: boolean;
  fuente: string;
}

export const FUENTE_FESTIVOS = 'date-holidays (CC BY-SA 4.0)';

const SOLO_PUBLICOS = { types: ['public' as const] };

function dia(fecha: string): string {
  return fecha.slice(0, 10);
}

/** Primera letra en mayúscula: «La inmaculada concepción» queda igual; «navidad», «Navidad». */
function nombreLimpio(nombre: string): string {
  const n = nombre.trim();
  return n.charAt(0).toLocaleUpperCase('es-ES') + n.slice(1);
}

/**
 * Festivos públicos de un país y, si la biblioteca la conoce, de su región, para un año.
 * Un día que es festivo en todo el país va como nacional; el resto, como regional.
 * Si dos festivos caen el mismo día, queda el primero.
 */
export function festivosPublicos(pais: string, region: string | null, anio: number): FestivosDelAnio {
  const codigoPais = pais.toUpperCase();
  const codigoRegion = region ? region.toUpperCase() : null;
  const estados = new Holidays().getStates(codigoPais) ?? {};
  const regionConocida = codigoRegion !== null && Object.prototype.hasOwnProperty.call(estados, codigoRegion);

  const delPais = new Holidays(codigoPais, SOLO_PUBLICOS).getHolidays(anio, 'es');
  const nacionales = new Set(delPais.map((h) => dia(h.date)));
  const lista = regionConocida ? new Holidays(codigoPais, codigoRegion!, SOLO_PUBLICOS).getHolidays(anio, 'es') : delPais;

  const vistos = new Set<string>();
  const festivos: FestivoPublico[] = [];
  for (const h of lista) {
    const fecha = dia(h.date);
    if (!fecha.startsWith(`${anio}-`) || vistos.has(fecha)) continue;
    vistos.add(fecha);
    festivos.push({ fecha, nombre: nombreLimpio(h.name), ambito: nacionales.has(fecha) ? 'nacional' : 'regional' });
  }
  festivos.sort((a, b) => a.fecha.localeCompare(b.fecha));
  return { festivos, regionConocida, fuente: FUENTE_FESTIVOS };
}

/** El nombre de una región para enseñarlo: «IB» en España es «Illes Balears». Si no se conoce, el código. */
export function nombreRegion(pais: string, region: string): string {
  const estados = new Holidays().getStates(pais.toUpperCase(), 'es') ?? {};
  return (estados as Record<string, string>)[region.toUpperCase()] ?? region;
}
