import { NextResponse, type NextRequest } from 'next/server';
import { contexto, datosDelMes, mesActual } from '@/lib/datos';
import { fechaConAnio, hoy, leerMes, mesSiguiente } from '@/lib/fechas';
import { MESES } from '@/lib/planilla';
import { escribirCalendario } from '@/lib/planillaExcel';

// GET /api/planilla?mes=AAAA-MM[&hasta=AAAA-MM]: el calendario de uno a cuatro meses en Excel, una
// hoja por mes, con el mismo aspecto que la vista para imprimir. Lee con la sesión de quien pide:
// el equipo saca lo publicado y quien gestiona, también los borradores.
export async function GET(request: NextRequest) {
  const ctx = await contexto();
  if (!ctx?.unidad) return NextResponse.json({ error: 'Hace falta iniciar sesión.' }, { status: 401 });
  const u = ctx.unidad;
  const desde = leerMes(request.nextUrl.searchParams.get('mes')) ?? mesActual(u.zona);
  const hasta = leerMes(request.nextUrl.searchParams.get('hasta')) ?? desde;
  const meses: Array<{ anio: number; mes: number }> = [];
  for (let m = desde; m.anio * 12 + m.mes <= hasta.anio * 12 + hasta.mes && meses.length < 4; m = mesSiguiente(m.anio, m.mes)) meses.push(m);
  if (!meses.length) return NextResponse.json({ error: 'El rango de meses no vale.' }, { status: 400 });
  const datos = await Promise.all(meses.map((m) => datosDelMes(ctx, m.anio, m.mes)));
  const unidad = u.centro ? `${u.nombre} · ${u.centro}` : u.nombre;
  const libro = await escribirCalendario(
    datos.map((d) => d.calendario),
    datos[0].tipos,
    { unidad, generado: fechaConAnio(hoy(u.zona)) },
  );
  const primero = meses[0];
  const ultimo = meses[meses.length - 1];
  const nombre =
    meses.length === 1
      ? `Relevo ${u.nombre} ${MESES[primero.mes - 1]} ${primero.anio}.xlsx`
      : `Relevo ${u.nombre} ${MESES[primero.mes - 1]} ${primero.anio} a ${MESES[ultimo.mes - 1]} ${ultimo.anio}.xlsx`;
  const ascii = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 ._-]/g, '');
  return new NextResponse(Buffer.from(libro), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      'Cache-Control': 'private, no-store',
    },
  });
}
