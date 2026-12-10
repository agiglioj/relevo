import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sugerirMes, type DatosSugerencia, type Sugerencia } from '../../src/lib/generador.ts';

// Un mes inventado en UTC (así la hora de cada turno se lee tal cual): febrero de 2027, que
// empieza en lunes y tiene cuatro semanas justas. Mañana de 8 a 15 con un mínimo, una guardia por
// día (de 15 a 8 entre semana y de 8 a 8 el fin de semana) y los descansos de un hospital público.
const M = 'tipo-m';
const G = 'tipo-g';
const GF = 'tipo-gf';
const DIA = 86400000;

function mes(
  personas: Array<{ id: string; min?: number; max?: number; contratos?: Array<{ desde: string; hasta: string | null }> }>,
  opciones: { minimoManana?: number; ausencias?: DatosSugerencia['ausencias']; turnos?: DatosSugerencia['turnos']; reparto?: DatosSugerencia['reparto'] } = {},
): DatosSugerencia {
  const dias: DatosSugerencia['dias'] = [];
  const puestos: DatosSugerencia['puestos'] = [];
  for (let d = 1; d <= 28; d++) {
    const fecha = `2027-02-${String(d).padStart(2, '0')}`;
    const dia_semana = ((d - 1) % 7) + 1;
    const clase = dia_semana >= 6 ? 'fin_de_semana' : 'laborable';
    dias.push({ fecha, clase, dia_semana });
    const en = (hora: string, minutos: number) => {
      const inicio = Date.parse(`${fecha}T${hora}:00Z`);
      return { inicio: new Date(inicio).toISOString(), fin: new Date(inicio + minutos * 60000).toISOString() };
    };
    if (clase === 'laborable') {
      puestos.push({ fecha, tipo_turno_id: M, ...en('08:00', 420), requeridas: opciones.minimoManana ?? 2, tope: null });
      puestos.push({ fecha, tipo_turno_id: G, ...en('15:00', 1020), requeridas: 1, tope: 1 });
    } else {
      puestos.push({ fecha, tipo_turno_id: GF, ...en('08:00', 1440), requeridas: 1, tope: 1 });
    }
  }
  return {
    zona: 'UTC',
    tipos: [
      { id: M, guardia: false, ordinario: true },
      { id: G, guardia: true, ordinario: false },
      { id: GF, guardia: true, ordinario: false },
    ],
    dias,
    puestos,
    personas: personas.map((p) => ({
      id: p.id,
      nombre: p.id,
      guardias_min: p.min ?? null,
      guardias_max: p.max ?? null,
      contratos: p.contratos ?? [{ desde: '2026-01-01', hasta: null }],
    })),
    ausencias: opciones.ausencias ?? [],
    turnos: opciones.turnos ?? [],
    reglas: [
      { clave: 'descanso_tras_turno', persona_id: null, tipo_turno_id: G, minutos: 1440 },
      { clave: 'descanso_tras_turno', persona_id: null, tipo_turno_id: GF, minutos: 2160 },
    ],
    reparto: opciones.reparto ?? [],
  };
}

const dia = (fecha: string) => Number(fecha.slice(8, 10));
function de(s: Sugerencia, persona: string, tipos: string[]) {
  return s.turnos.filter((t) => t.persona_id === persona && tipos.includes(t.tipo_turno_id)).map((t) => dia(t.fecha)).sort((a, b) => a - b);
}

test('cubre cada guardia una vez y respeta los descansos de un hospital público', async () => {
  const personas = ['ana', 'bea', 'carla', 'dani', 'eva', 'fran', 'gil'].map((id) => ({ id, min: 3, max: 5 }));
  const datos = mes(personas);
  const s = await sugerirMes(datos, { segundos: 15 });
  assert.equal(s.sinCubrir.length, 0, 'sin guardias sin cubrir');
  for (let d = 1; d <= 28; d++) {
    const n = s.turnos.filter((t) => dia(t.fecha) === d && (t.tipo_turno_id === G || t.tipo_turno_id === GF)).length;
    assert.equal(n, 1, `una guardia el día ${d}`);
  }
  for (const { id } of personas) {
    const guardias = de(s, id, [G, GF]);
    const mananas = new Set(de(s, id, [M]));
    assert.ok(guardias.length >= 3 && guardias.length <= 5, `${id}: entre 3 y 5 guardias (${guardias.length})`);
    for (let k = 1; k < guardias.length; k++) assert.ok(guardias[k] - guardias[k - 1] >= 2, `${id}: sin guardias en días seguidos`);
    for (const g of guardias) {
      const finDeSemana = ((g - 1) % 7) + 1 >= 6;
      assert.ok(!mananas.has(g + 1), `${id}: el día ${g + 1} es su saliente`);
      if (finDeSemana) {
        assert.ok(!mananas.has(g + 2) && !guardias.includes(g + 2), `${id}: tras la guardia del ${g}, 36 h de descanso`);
      } else {
        assert.ok(mananas.has(g), `${id}: la guardia del día ${g} sigue a su mañana`);
      }
    }
  }
  for (const d of datos.dias.filter((x) => x.clase === 'laborable')) {
    const hay = s.turnos.filter((t) => t.fecha === d.fecha && t.tipo_turno_id === M).length;
    assert.ok(hay >= 2, `la mañana del ${d.fecha} tiene al menos dos`);
  }
});

test('no pone a nadie en sus ausencias ni encima de lo que ya tiene', async () => {
  const personas = ['ana', 'bea', 'carla', 'dani', 'eva', 'fran'].map((id) => ({ id, min: 2, max: 6 }));
  const vacaciones = { persona_id: 'ana', inicio: '2027-02-08T00:00:00Z', fin: '2027-02-15T00:00:00Z' };
  const fija = { persona_id: 'bea', tipo_turno_id: G, inicio: '2027-02-10T15:00:00Z', fin: '2027-02-11T08:00:00Z', de_la_unidad: true, rellenable: false };
  const mananaFija = { persona_id: 'bea', tipo_turno_id: M, inicio: '2027-02-10T08:00:00Z', fin: '2027-02-10T15:00:00Z', de_la_unidad: true, rellenable: false };
  const s = await sugerirMes(mes(personas, { ausencias: [vacaciones], turnos: [fija, mananaFija] }), { segundos: 15 });
  const ana = s.turnos.filter((t) => t.persona_id === 'ana').map((t) => dia(t.fecha));
  assert.ok(ana.every((d) => d < 8 || d > 14), 'Ana no trabaja en sus vacaciones');
  assert.ok(!s.turnos.some((t) => dia(t.fecha) === 10 && (t.tipo_turno_id === G || t.tipo_turno_id === GF)), 'la guardia del 10 ya la tiene Bea');
  assert.ok(!s.turnos.some((t) => t.persona_id === 'bea' && dia(t.fecha) === 11), 'el 11 es el saliente de Bea');
  assert.ok(!s.turnos.some((t) => t.persona_id === 'bea' && dia(t.fecha) === 10), 'y su mañana del 10 ya está');
});

test('reparte fines de semana en proporción a las guardias de cada uno', async () => {
  // 28 guardias: quien hace 8 hace el doble de fines de semana que quien hace 4.
  const personas = [
    { id: 'ana', min: 8, max: 8 },
    { id: 'bea', min: 4, max: 4 },
    { id: 'carla', min: 4, max: 4 },
    { id: 'dani', min: 6, max: 6 },
    { id: 'eva', min: 6, max: 6 },
  ];
  const s = await sugerirMes(mes(personas, { minimoManana: 1 }), { segundos: 20 });
  assert.equal(s.sinCubrir.length, 0);
  const finde = (id: string) => s.reparto.find((r) => r.persona_id === id)!;
  for (const p of personas) assert.equal(finde(p.id).guardias, p.max, `${p.id} hace lo que pidió`);
  const fines = (id: string) => finde(id).sabados + finde(id).domingos;
  // 8 de 28 guardias caen en fin de semana: lo justo es 8 × guardias / 28.
  for (const p of personas) {
    const justo = (8 * p.max) / 28;
    assert.ok(Math.abs(fines(p.id) - justo) <= 1, `${p.id}: ${fines(p.id)} fines de semana, lo justo es ${justo.toFixed(1)}`);
  }
});

test('con el reparto de los meses anteriores, compensa a quien le tocaron más fines de semana', async () => {
  const personas = ['ana', 'bea', 'carla', 'dani', 'eva', 'fran'].map((id) => ({ id, min: 4, max: 6 }));
  // En enero, Ana hizo 5 guardias y todas en fin de semana; Bea, 5 sin ninguno.
  const reparto = [
    { persona_id: 'ana', guardias: 5, viernes: 0, sabados: 3, domingos: 2, festivos: 0 },
    { persona_id: 'bea', guardias: 5, viernes: 0, sabados: 0, domingos: 0, festivos: 0 },
  ];
  const s = await sugerirMes(mes(personas, { reparto }), { segundos: 20 });
  const fines = (id: string) => s.turnos.filter((t) => t.persona_id === id && t.tipo_turno_id === GF).length;
  assert.ok(fines('ana') <= 1, `Ana casi no hace fines de semana en febrero (${fines('ana')})`);
  assert.ok(fines('bea') >= 2, `Bea hace más (${fines('bea')})`);
  assert.ok(DIA > 0);
});

test('quien entra a mitad de mes no tiene turnos antes de su contrato', async () => {
  const personas = [
    ...['ana', 'bea', 'carla', 'dani', 'eva', 'fran'].map((id) => ({ id, min: 3, max: 6 })),
    { id: 'rosa', min: 2, max: 3, contratos: [{ desde: '2027-02-15', hasta: null }] },
    { id: 'tomeu', min: 1, max: 2, contratos: [{ desde: '2026-01-01', hasta: '2027-02-10' }] },
  ];
  const s = await sugerirMes(mes(personas), { segundos: 15 });
  const rosa = s.turnos.filter((t) => t.persona_id === 'rosa');
  const tomeu = s.turnos.filter((t) => t.persona_id === 'tomeu');
  assert.ok(rosa.length > 0 && rosa.every((t) => t.fecha >= '2027-02-15'), `Rosa empieza el 15 (${rosa.map((t) => dia(t.fecha)).join(', ')})`);
  assert.ok(tomeu.length > 0 && tomeu.every((t) => t.fecha <= '2027-02-10'), `Tomeu termina el 10 (${tomeu.map((t) => dia(t.fecha)).join(', ')})`);
});

test('un puesto sin nadie publicado sigue sin cubrir; uno en borrador lo ocupa la propuesta', async () => {
  const personas = ['ana', 'bea', 'carla', 'dani', 'eva', 'fran', 'gil'].map((id) => ({ id, min: 3, max: 5 }));
  const hueco = (fecha: string, rellenable: boolean) => ({
    persona_id: null,
    tipo_turno_id: G,
    inicio: `${fecha}T15:00:00Z`,
    fin: new Date(Date.parse(`${fecha}T15:00:00Z`) + 1020 * 60000).toISOString(),
    de_la_unidad: true,
    rellenable,
  });
  const s = await sugerirMes(mes(personas, { turnos: [hueco('2027-02-03', false), hueco('2027-02-04', true)] }), { segundos: 15 });
  const guardiasDel = (d: number) => s.turnos.filter((t) => dia(t.fecha) === d && t.tipo_turno_id === G).length;
  assert.equal(guardiasDel(3), 0, 'el 3 ya tiene su puesto (publicado, sin nadie): no se pone a otra persona encima');
  assert.deepEqual(
    s.sinCubrir.map((x) => dia(x.fecha)),
    [3],
    'y la propuesta lo da como sin cubrir',
  );
  assert.equal(guardiasDel(4), 1, 'el puesto del 4 sigue en borrador: la propuesta pone a alguien, que lo ocupará al guardarse');
});

