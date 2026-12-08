import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diasDesdePascua, domingoDePascua, festivoEnAnio, instante, local } from '../../src/lib/fechas.ts';

test('domingos de Pascua', () => {
  assert.equal(domingoDePascua(2019), '2019-04-21');
  assert.equal(domingoDePascua(2026), '2026-04-05');
  assert.equal(domingoDePascua(2027), '2027-03-28');
  assert.equal(domingoDePascua(2028), '2028-04-16');
  assert.equal(domingoDePascua(2038), '2038-04-25');
  assert.equal(diasDesdePascua('2026-04-02'), -3);
  assert.equal(diasDesdePascua('2026-04-06'), 1);
  assert.equal(diasDesdePascua('2027-03-26'), -2);
});

test('festivos que se repiten', () => {
  const jueves = { fecha: '2026-04-02', cadaAnio: true, pascua: -3 };
  assert.equal(festivoEnAnio(jueves, 2026), '2026-04-02');
  assert.equal(festivoEnAnio(jueves, 2027), '2027-03-25');
  assert.equal(festivoEnAnio(jueves, 2028), '2028-04-13');
  assert.equal(festivoEnAnio(jueves, 2025), null);
  assert.equal(festivoEnAnio({ fecha: '2026-12-24', cadaAnio: true, pascua: null }, 2030), '2030-12-24');
  assert.equal(festivoEnAnio({ fecha: '2026-11-01', cadaAnio: false, pascua: null }, 2027), null);
});

test('hora local en Madrid y en Santiago, con los cambios de hora', () => {
  assert.equal(instante('2026-12-08', '00:00', 'Europe/Madrid'), '2026-12-07T23:00:00.000Z');
  assert.equal(instante('2027-07-01', '09:00', 'Europe/Madrid'), '2027-07-01T07:00:00.000Z');
  assert.equal(instante('2027-07-01', '09:00', 'America/Santiago'), '2027-07-01T13:00:00.000Z');
  assert.deepEqual(local('2027-01-15T12:00:00Z', 'America/Santiago'), { fecha: '2027-01-15', hora: '09:00' });
});
