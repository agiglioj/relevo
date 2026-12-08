import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cuandoFijo, franjasDe, parteFijo } from '../../src/lib/fijos.ts';

test('cuándo cae un turno fijo, en palabras', () => {
  const casos: Array<[Parameters<typeof cuandoFijo>[0], string]> = [
    [{ diaSemana: 2, semanas: null, desplazamiento: 0 }, 'Todos los martes'],
    [{ diaSemana: 6, semanas: [-1], desplazamiento: 0 }, 'El último sábado de cada mes'],
    [{ diaSemana: 7, semanas: [2, 1], desplazamiento: 0 }, 'El 1.º y el 2.º domingo de cada mes'],
    [{ diaSemana: 7, semanas: [1, 2], desplazamiento: -1 }, 'El sábado antes del 1.º y el 2.º domingo de cada mes'],
    [{ diaSemana: 7, semanas: [-1, 1, 3], desplazamiento: 0 }, 'El 1.º, el 3.º y el último domingo de cada mes'],
    [{ diaSemana: 1, semanas: [-1], desplazamiento: -1 }, 'El domingo antes del último lunes de cada mes'],
    [{ diaSemana: 7, semanas: null, desplazamiento: -1 }, 'Todos los sábados'],
    [{ diaSemana: 3, semanas: [1], desplazamiento: 2 }, '2 días después del 1.º miércoles de cada mes'],
  ];
  for (const [f, esperado] of casos) assert.equal(cuandoFijo(f), esperado);
});

test('partes de una guardia de 24 h', () => {
  const g24 = { inicio: '09:00', minutos: 1440 };
  assert.equal(
    franjasDe(g24).map((x) => x.etiqueta).join(' | '),
    'El turno entero | La mañana (09:00 a 15:00) | La tarde y la noche (15:00 a 09:00) | La noche (21:00 a 09:00)',
  );
  assert.equal(parteFijo({ desdeHora: '15:00', hastaHora: '09:00' }, g24), 'la tarde y la noche (15:00 a 09:00)');
  assert.equal(parteFijo({ desdeHora: null, hastaHora: null }, g24), null);
});
