import { test } from 'node:test';
import assert from 'node:assert/strict';
import { etiquetaEvento, finDe, leerImporte, resumenEvento, textoAviso, textoImporte, trozosPorDia } from '../../src/lib/agenda.ts';
import { instante } from '../../src/lib/fechas.ts';

const Z = 'Europe/Madrid';
const i = (f: string, h: string) => instante(f, h, Z);

test('trozos de un evento por día', () => {
  const g = trozosPorDia(i('2027-04-06', '09:00'), i('2027-04-07', '09:00'), Z);
  assert.equal(g.length, 1);
  assert.equal(g[0].fecha, '2027-04-06');
  assert.ok(g[0].diaSiguiente);
  assert.equal(g[0].fin, '09:00');
  const congreso = trozosPorDia(i('2027-04-05', '09:00'), i('2027-04-09', '18:00'), Z);
  assert.equal(congreso.map((x) => `${x.fecha.slice(8)} ${x.texto}`).join(' | '), '05 desde las 09:00 | 06 todo el día | 07 todo el día | 08 todo el día | 09 hasta las 18:00');
  const enteros = trozosPorDia(i('2027-04-05', '00:00'), i('2027-04-08', '00:00'), Z);
  assert.equal(enteros.length, 3);
  assert.ok(enteros.every((x) => x.texto === 'todo el día'));
});

test('etiquetas y resúmenes', () => {
  assert.equal(etiquetaEvento(i('2026-12-08', '15:00'), i('2026-12-08', '22:00'), Z), 'mar 8 dic · 15:00–22:00');
  assert.equal(etiquetaEvento(i('2027-04-06', '09:00'), i('2027-04-07', '09:00'), Z), 'mar 6 abr · 09:00–09:00 (+1)');
  assert.equal(etiquetaEvento(i('2027-04-05', '09:00'), i('2027-04-09', '18:00'), Z), 'Del lun 5 abr, 09:00, al vie 9 abr, 18:00');
  assert.equal(resumenEvento({ fecha: '2027-04-06', hora: '09:00' }, { fecha: '2027-04-07', hora: '09:00' }, 1440), 'Del martes 6 de abril a las 09:00 al miércoles 7 a las 09:00 (24 h).');
  assert.equal(resumenEvento({ fecha: '2027-03-30', hora: '09:00' }, { fecha: '2027-04-02', hora: '09:00' }, 4320), 'Del martes 30 de marzo a las 09:00 al viernes 2 de abril a las 09:00 (3 días).');
});

test('el cambio de hora no mueve el fin de una guardia', () => {
  assert.deepEqual(finDe('2027-03-27', '09:00', 1440, Z), { fecha: '2027-03-28', hora: '09:00' });
  assert.deepEqual(finDe('2027-03-28', '01:00', 120, Z), { fecha: '2027-03-28', hora: '04:00' });
});

test('importes', () => {
  assert.equal(leerImporte('450', 'EUR'), 45000);
  assert.equal(leerImporte('450,50', 'EUR'), 45050);
  assert.equal(leerImporte('60000', 'CLP'), 60000);
  assert.equal(leerImporte('abc', 'EUR'), null);
  assert.equal(textoImporte(45050, 'EUR'), '450,50');
  assert.equal(textoImporte(45000, 'EUR'), '450');
  assert.equal(textoImporte(null, null), '');
});

test('avisos en palabras', () => {
  const ini = i('2027-04-07', '13:00');
  assert.equal(
    textoAviso({ clase: 'descanso', sigla: 'G24', nombre: 'Guardia 24 h', inicio: i('2027-04-06', '09:00'), fin: i('2027-04-07', '09:00'), medida: 240, limite: 720 }, ini, Z),
    'Entre tu G24 del martes 6 de abril y esto te quedan 4 h de descanso; en la unidad, el mínimo es 12 h.',
  );
  assert.equal(
    textoAviso({ clase: 'continuo', sigla: 'G24', nombre: 'Guardia 24 h', inicio: i('2027-04-06', '09:00'), fin: i('2027-04-07', '09:00'), medida: 2160, limite: 1500 }, i('2027-04-07', '09:00'), Z),
    'Con tu G24 del martes 6 de abril suman 36 h de trabajo seguidas; en la unidad, el máximo es 25 h.',
  );
  assert.equal(
    textoAviso({ clase: 'cruce', sigla: 'D12', nombre: 'Día 12 h', inicio: i('2027-04-08', '09:00'), fin: i('2027-04-08', '21:00'), medida: null, limite: null }, ini, Z),
    'Se cruza con tu D12 del jueves 8 de abril, de 09:00 a 21:00.',
  );
  assert.equal(
    textoAviso({ clase: 'cruce_agenda', sigla: 'G24 CM', nombre: 'Guardia Can Misses', inicio: i('2027-04-06', '09:00'), fin: i('2027-04-07', '09:00'), medida: null, limite: null }, ini, Z),
    'Se cruza con «Guardia Can Misses» de tu agenda, mar 6 abr · 09:00–09:00 (+1).',
  );
});
