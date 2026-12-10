import { NextResponse, type NextRequest } from 'next/server';
import { conUnidad, contexto } from '@/lib/datos';
import { hoy, leerMes, MESES, primerDia } from '@/lib/fechas';
import { sugerirMes, type DatosSugerencia, type RespuestaSugerencia, type Sugerencia } from '@/lib/generador';
import { clienteServidor } from '@/lib/supabase/servidor';
import type { Json } from '@/lib/supabase/tipos';

// HiGHS tiene 25 s para buscar el reparto; con la lectura y el guardado, sobra con un minuto.
export const maxDuration = 60;

// POST /api/sugerencia {"mes": "AAAA-MM"}: la propuesta de guardias de un mes que no ha empezado,
// para una unidad que reparte guardias según lo que pide cada uno. La base da los datos y vuelve a
// revisar los permisos y cada turno al guardarla: los turnos entran en borrador, en lugar de los
// de la propuesta anterior, y los que puso alguien a mano se quedan.
export async function POST(request: NextRequest) {
  const ctx = conUnidad(await contexto());
  if (!ctx) return NextResponse.json({ error: 'Hace falta iniciar sesión.' }, { status: 401 });
  if (!ctx.gestiona) return NextResponse.json({ error: 'Solo quien gestiona el cuadrante puede pedir la propuesta.' }, { status: 403 });
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return NextResponse.json({ error: 'Falta el mes.' }, { status: 400 });
  }
  const pedido = cuerpo && typeof cuerpo === 'object' && 'mes' in cuerpo && typeof cuerpo.mes === 'string' ? cuerpo.mes : null;
  const m = leerMes(pedido);
  if (!m) return NextResponse.json({ error: 'Falta el mes.' }, { status: 400 });
  const u = ctx.unidad;
  const nombreMes = MESES[m.mes - 1];
  if (primerDia(m.anio, m.mes) <= hoy(u.zona)) {
    return NextResponse.json({ error: `${nombreMes[0].toUpperCase()}${nombreMes.slice(1)} ya empezó: sus guardias se cambian a mano en el cuadrante.` }, { status: 409 });
  }
  const sb = await clienteServidor();
  const args = { p_nodo: u.nodoId, p_estamento: u.estamentoId, p_ejercicio: m.anio, p_periodo: m.mes };
  const { data, error } = await sb.rpc('datos_sugerencia', args);
  if (error) return NextResponse.json({ error: error.message }, { status: 422 });
  const datos = data as unknown as DatosSugerencia;
  if (!datos.tipos.some((t) => t.guardia)) {
    return NextResponse.json({ error: 'Esta unidad no tiene turnos de guardia que repartir: su propuesta sale de los fijos y las secuencias.' }, { status: 422 });
  }
  if (!datos.personas.some((p) => (p.guardias_max ?? 0) > 0)) {
    return NextResponse.json({ error: `Nadie ha pedido guardias para ${nombreMes}. Cada uno deja su mínimo y su máximo en Guardias del mes.` }, { status: 422 });
  }
  let sugerencia: Sugerencia;
  try {
    sugerencia = await sugerirMes(datos, { segundos: 25 });
  } catch (e) {
    console.error('sugerirMes', e);
    return NextResponse.json({ error: 'El generador no terminó la propuesta. Prueba otra vez en un momento.' }, { status: 500 });
  }
  // HiGHS ocupa el proceso mientras busca: la conexión que quedó abierta con la base puede haberse
  // cerrado entretanto y la petición falla sin llegar. Guardar otra vez deja lo mismo (la propuesta
  // del generador se sustituye entera), así que se reintenta una vez.
  const guardar = () => sb.rpc('aplicar_sugerencia', { ...args, p_turnos: sugerencia.turnos as unknown as Json });
  let { error: errGuardar } = await guardar();
  if (errGuardar && /fetch failed/i.test(errGuardar.message)) ({ error: errGuardar } = await guardar());
  if (errGuardar) return NextResponse.json({ error: errGuardar.message }, { status: 422 });
  const guardia = new Set(datos.tipos.filter((t) => t.guardia).map((t) => t.id));
  const nombre = new Map(datos.personas.map((p) => [p.id, p.nombre]));
  const respuesta: RespuestaSugerencia = {
    estado: sugerencia.estado,
    guardias: sugerencia.turnos.filter((t) => guardia.has(t.tipo_turno_id)).length,
    mananas: sugerencia.turnos.filter((t) => !guardia.has(t.tipo_turno_id)).length,
    sinCubrir: sugerencia.sinCubrir.reduce((n, x) => n + x.faltan, 0),
    bajoMinimo: sugerencia.bajoMinimo.map((x) => ({ nombre: nombre.get(x.persona_id) ?? 'Alguien', guardias: x.guardias, minimo: x.minimo })),
    mananaCorta: sugerencia.mananaCorta,
    segundos: sugerencia.segundos,
  };
  return NextResponse.json(respuesta, { headers: { 'Cache-Control': 'no-store' } });
}
