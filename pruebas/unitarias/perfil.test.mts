import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clavePerfil, inicioDePerfil, valorPerfil } from '../../src/lib/perfil.ts';

const NODO = '22956704-dae3-417d-8b5f-a71add1d199b';
const EST = 'dd93bbc1-71b7-495b-87a8-414287f3a945';

test('la cookie guarda el perfil y la unidad que se mira', () => {
  assert.equal(valorPerfil({ clave: 'admin', nodoId: NODO, estamentoId: EST }), `admin|${NODO}|${EST}`);
});

test('a la base solo va una clave con forma conocida', () => {
  assert.equal(clavePerfil(`admin|${NODO}|${EST}`), 'admin');
  assert.equal(clavePerfil(`u:${NODO}:${EST}|${NODO}|${EST}`), `u:${NODO}:${EST}`);
  assert.equal(clavePerfil(`c:${NODO}|${NODO}|${EST}`), `c:${NODO}`);
  assert.equal(clavePerfil(undefined), null);
  assert.equal(clavePerfil(''), null);
  assert.equal(clavePerfil('superadmin|x|y'), null);
  assert.equal(clavePerfil(`u:${NODO}|${NODO}|${EST}`), null);
  assert.equal(clavePerfil(`c:${NODO}\r\nx-otra: 1|a|b`), null);
});

test('con un perfil de trabajo se entra a los turnos propios; con los demás, al cuadrante', () => {
  assert.equal(inicioDePerfil('trabajo'), '/mi-horario');
  assert.equal(inicioDePerfil('administracion'), '/cuadrante');
  assert.equal(inicioDePerfil('cargo'), '/cuadrante');
});
