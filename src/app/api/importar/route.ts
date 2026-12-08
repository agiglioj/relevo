import { NextResponse, type NextRequest } from 'next/server';
import { conUnidad, contexto } from '@/lib/datos';
import { prepararImportacion, type Opciones } from '@/lib/importar';
import { LIMITES } from '@/lib/planillaExcel';
import { clienteServidor } from '@/lib/supabase/servidor';

// POST /api/importar (multipart): la planilla (.xlsx, hasta 2 MB) y, si se eligió algo en la
// revisión, el formato, los nombres y los días en los que vale la otra hoja. Lee el archivo en
// memoria, no lo guarda y no crea nada: devuelve la lectura comparada con lo que ya hay.
export async function POST(request: NextRequest) {
  const ctx = conUnidad(await contexto());
  if (!ctx) return NextResponse.json({ error: 'Hace falta iniciar sesión.' }, { status: 401 });
  if (!ctx.gestiona) return NextResponse.json({ error: 'Solo quien gestiona el cuadrante puede importar la planilla.' }, { status: 403 });
  let datos: FormData;
  try {
    datos = await request.formData();
  } catch {
    return NextResponse.json({ error: 'No llegó el archivo.' }, { status: 400 });
  }
  const archivo = datos.get('archivo');
  if (!(archivo instanceof File)) return NextResponse.json({ error: 'No llegó el archivo.' }, { status: 400 });
  if (archivo.size > LIMITES.bytes) return NextResponse.json({ error: 'El archivo pasa de 2 MB. ¿Es la planilla?' }, { status: 413 });
  if (!/\.xlsx$/i.test(archivo.name)) return NextResponse.json({ error: 'Sube la planilla en Excel (.xlsx). Desde Google Sheets: Archivo, Descargar, Microsoft Excel.' }, { status: 415 });
  const opciones: Opciones = {};
  try {
    const f = datos.get('formato');
    if (typeof f === 'string' && f) opciones.formato = JSON.parse(f);
    const n = datos.get('nombres');
    if (typeof n === 'string' && n) opciones.nombres = JSON.parse(n);
    const m = datos.get('marcas');
    if (typeof m === 'string' && m) opciones.marcas = JSON.parse(m);
    const o = datos.get('otraHoja');
    if (typeof o === 'string' && o) opciones.otraHoja = JSON.parse(o);
  } catch {
    return NextResponse.json({ error: 'Las opciones de la revisión no son válidas.' }, { status: 400 });
  }
  try {
    const sb = await clienteServidor();
    const respuesta = await prepararImportacion(sb, ctx.unidad, archivo.name, new Uint8Array(await archivo.arrayBuffer()), opciones);
    return NextResponse.json(respuesta, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const texto = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: /zip|central directory|signature/i.test(texto) ? 'No se pudo abrir el archivo como Excel.' : texto }, { status: 422 });
  }
}
