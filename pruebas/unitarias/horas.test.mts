import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jornadaDelMes, jornadaEntre } from '../../src/lib/horas.ts';

const mensual = (desde: string, hasta: string | null) => [{ jornada_minutos: 9000, jornada_periodo: 'mes' as const, vigente_desde: desde, vigente_hasta: hasta }];

test('jornada de un contrato mensual', () => {
  assert.equal(jornadaEntre(mensual('2026-01-01', null), '2026-01-01', '2026-12-31'), 108000);
  assert.equal(jornadaDelMes(mensual('2026-01-01', null), 2026, 2), 9000);
  // A mitad de febrero: medio febrero y diez meses enteros (la base, por días del año, da 94.685).
  assert.equal(jornadaEntre(mensual('2026-02-15', '2026-12-31'), '2026-01-01', '2026-12-31'), 94500);
});

test('jornada anual y semanal', () => {
  const anual = [{ jornada_minutos: 96000, jornada_periodo: 'ejercicio' as const, vigente_desde: '2026-01-01', vigente_hasta: null }];
  assert.equal(jornadaEntre(anual, '2026-01-01', '2026-12-31'), 96000);
  const semanal = [{ jornada_minutos: 2250, jornada_periodo: 'semana' as const, vigente_desde: '2026-01-01', vigente_hasta: null }];
  assert.equal(jornadaEntre(semanal, '2026-01-05', '2026-01-11'), 2250);
});
