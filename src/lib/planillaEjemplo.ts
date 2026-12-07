// El formato de la planilla de la UCI de Juaneda Miramar, tal como queda al importarla la primera
// vez, y su cobertura. Lo usan las pruebas (scripts/planilla.mts) y la página de piezas. En la app
// salen de la base: formatos_planilla y coberturas.

import type { CoberturaPlanilla, FormatoPlanilla } from './planilla.ts';

export const FORMATO_MIRAMAR: FormatoPlanilla = {
  version: 1,
  franjas: [
    { etiqueta: 'M', nombre: 'mañana', inicio: '09:00', fin: '15:00' },
    { etiqueta: 'T', nombre: 'tarde', inicio: '15:00', fin: '21:00' },
    { etiqueta: 'N', nombre: 'noche', inicio: '21:00', fin: '09:00' },
  ],
  tipos: [
    { tipo: 'g24', sigla: 'G24', nombre: 'Guardia 24 h', franjas: ['M', 'T', 'N'], marca: { mayusculas: true } },
    { tipo: 'd12', sigla: 'D12', nombre: 'Día 12 h', franjas: ['M', 'T'], marca: { color: 'rojo' } },
    { tipo: 'm6', sigla: 'M6', nombre: 'Mañana 6 h', franjas: ['M'], marca: { color: 'negro' } },
  ],
  combinar: ['N'],
  otrasMarcas: 'deducir',
  huecos: 'primero',
};

// Entre semana un turno de 6 h, uno de 12 h y la guardia; el fin de semana y los festivos, el de
// 6 h y la guardia. Si la guardia va con dos, la segunda ocupa el lugar del de 12 entre semana y
// del de 6 el fin de semana.
export const COBERTURA_PLANILLA_MIRAMAR: CoberturaPlanilla = {
  laborable: { requeridas: { m6: 1, d12: 1, g24: 1 }, reemplazo: { tipo: 'g24', enLugarDe: 'd12' } },
  fin_de_semana: { requeridas: { m6: 1, d12: 0, g24: 1 }, reemplazo: { tipo: 'g24', enLugarDe: 'm6' } },
  festivo: { requeridas: { m6: 1, d12: 0, g24: 1 }, reemplazo: { tipo: 'g24', enLugarDe: 'm6' } },
};
