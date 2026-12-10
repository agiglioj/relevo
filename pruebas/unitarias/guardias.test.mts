import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardiasQueHacenFalta, resumenPeticiones } from '../../src/lib/guardias.ts';
import { pedirJson } from '../../src/lib/pedir.ts';

test('lo que pide el equipo se cuenta igual en el cuadrante y en Guardias del mes', () => {
  const equipo = [{ id: 'ana' }, { id: 'bea' }, { id: 'carla' }, { id: 'dani' }];
  const peticiones = [
    { persona_id: 'ana', guardias_min: 3, guardias_max: 5 },
    { persona_id: 'bea', guardias_min: 0, guardias_max: 0 },
    { persona_id: 'carla', guardias_min: 2, guardias_max: 4 },
    { persona_id: 'rosa', guardias_min: 4, guardias_max: 6 },
  ];
  assert.deepEqual(resumenPeticiones(equipo, peticiones), { piden: 2, min: 5, max: 9, sinPedir: 1 }, 'quien pide cero o no es del equipo ese mes no suma');
  const cobertura = [
    { fecha: '2027-01-31', tipo_turno_id: 'g', requeridas: 1 },
    { fecha: '2027-02-01', tipo_turno_id: 'g', requeridas: 1 },
    { fecha: '2027-02-01', tipo_turno_id: 'm', requeridas: 6 },
    { fecha: '2027-02-02', tipo_turno_id: 'g', requeridas: 2 },
    { fecha: '2027-02-03', tipo_turno_id: 'g', requeridas: null },
  ];
  assert.equal(guardiasQueHacenFalta(cobertura, new Set(['g']), '2027-02-01', '2027-02-28'), 3, 'solo las guardias de los días del mes');
});

test('si la ruta no contesta en JSON, el error se dice en castellano', async () => {
  const original = globalThis.fetch;
  const con = (r: () => Promise<Response>) => {
    globalThis.fetch = r as typeof fetch;
  };
  try {
    con(async () => Response.json({ error: 'Nadie ha pedido guardias para enero.' }, { status: 422 }));
    await assert.rejects(pedirJson('/x', {}, 'No se pudo hacer la propuesta.'), { message: 'Nadie ha pedido guardias para enero.' });
    con(async () => new Response('<!DOCTYPE html><p>An error occurred</p>', { status: 504 }));
    await assert.rejects(pedirJson('/x', {}, 'No se pudo hacer la propuesta.'), { message: 'No se pudo hacer la propuesta. Tardó demasiado: prueba otra vez.' });
    con(async () => new Response('Internal Server Error', { status: 500 }));
    await assert.rejects(pedirJson('/x', {}, 'No se pudo hacer la propuesta.'), { message: 'No se pudo hacer la propuesta. Prueba otra vez en un momento.' });
    con(async () => {
      throw new TypeError('Failed to fetch');
    });
    await assert.rejects(pedirJson('/x', {}, 'No se pudo leer la planilla.'), { message: 'No se pudo leer la planilla. No hay conexión: prueba otra vez.' });
    con(async () => Response.json({ guardias: 62 }));
    assert.deepEqual(await pedirJson('/x', {}, 'No se pudo hacer la propuesta.'), { guardias: 62 });
  } finally {
    globalThis.fetch = original;
  }
});
