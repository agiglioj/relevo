import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarioIcs, plegar, textoIcs, utc } from '../../src/lib/ics.ts';

test('el texto se escapa como pide el formato', () => {
  assert.equal(textoIcs('UCI; planta 2, cama 3'), 'UCI\\; planta 2\\, cama 3');
  assert.equal(textoIcs('a\\b'), 'a\\\\b');
  assert.equal(textoIcs('uno\r\ndos\ntres'), 'uno\\ndos\\ntres');
});

test('las horas van en UTC', () => {
  assert.equal(utc('2026-12-08T09:00:00+01:00'), '20261208T080000Z');
  assert.equal(utc('2027-07-01T09:00:00+02:00'), '20270701T070000Z');
});

test('las líneas largas se pliegan sin pasar de 75 octetos', () => {
  const larga = 'DESCRIPTION:' + 'Guardia de 24 h en la UCI, con pase de guardia y café. '.repeat(4);
  const plegada = plegar(larga);
  for (const linea of plegada.split('\r\n')) assert.ok(Buffer.byteLength(linea, 'utf8') <= 75);
  assert.equal(plegada.replace(/\r\n /g, ''), larga);
  assert.equal(plegar('SUMMARY:G24'), 'SUMMARY:G24');
});

test('el calendario lleva cada turno con su lugar escapado', () => {
  const ics = calendarioIcs(
    [{ id: 'a1', inicio: '2026-12-24T08:00:00Z', fin: '2026-12-25T08:00:00Z', sigla: 'G24', nombre: 'Guardia 24 h', unidad: 'UCI; Centro, Palma', estado: 'publicado', actualizado: '2026-12-01T10:00:00Z' }],
    new Date('2026-12-08T12:00:00Z'),
  );
  const lineas = ics.split('\r\n');
  assert.ok(lineas.includes('LOCATION:UCI\\; Centro\\, Palma'));
  assert.ok(lineas.includes('DTSTART:20261224T080000Z'));
  assert.ok(lineas.includes('DTSTAMP:20261208T120000Z'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});
