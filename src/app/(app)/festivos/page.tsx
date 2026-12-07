import type { Metadata } from 'next';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppBar } from '@/componentes/AppBar';
import type { FestivoVista } from '@/componentes/Festivos';
import { contexto, textoUnidad } from '@/lib/datos';
import { diaSemana, fechaLarga, hoy } from '@/lib/fechas';
import { FUENTE_FESTIVOS, nombreRegion } from '@/lib/festivos';
import { clienteServidor } from '@/lib/supabase/servidor';
import { EditorFestivos } from './EditorFestivos';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Festivos · Relevo' };

interface FilaFestivo {
  id: string;
  nodo_id: string | null;
  fecha: string;
  nombre: string;
  ambito: 'nacional' | 'regional' | 'local' | null;
  origen: 'calendario_publico' | 'manual';
  estado: 'propuesto' | 'confirmado' | 'descartado';
  cada_anio: boolean;
}

// Los festivos que cuentan en la unidad un año (S17): los del calendario público (propuestos hasta
// que alguien los revisa), los locales y los del centro, que se añaden a mano y pueden repetirse
// cada año.
export default async function Festivos({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const ctx = (await contexto())!;
  const u = ctx.unidad!;
  const anioPedido = Number((await searchParams).anio);
  const anio = anioPedido >= 2000 && anioPedido <= 2100 ? anioPedido : Number(hoy(u.zona).slice(0, 4));
  const sb = await clienteServidor();
  const [{ data: nodos }, { data: filas }, puede] = await Promise.all([
    sb.from('nodos').select('id,padre_id,nombre,pais,region'),
    sb.from('festivos').select('id,nodo_id,fecha,nombre,ambito,origen,estado,cada_anio'),
    sb.rpc('puede', { p_capacidad: 'cobertura', p_nodo: u.nodoId, p_estamento: u.estamentoId }),
  ]);
  const todos = nodos ?? [];
  const ancestros: string[] = [];
  for (let n: string | null = u.nodoId; n; n = todos.find((x) => x.id === n)?.padre_id ?? null) ancestros.push(n);
  // El lugar de los festivos: el primer nodo hacia arriba con país (el centro, en el piloto).
  const lugar = ancestros.map((id) => todos.find((x) => x.id === id)).find((x) => x?.pais) ?? todos.find((x) => x.id === u.nodoId);
  const region = lugar?.pais && lugar.region ? nombreRegion(lugar.pais, lugar.region) : '';
  const lista: FestivoVista[] = ((filas ?? []) as FilaFestivo[])
    .filter((f) => !f.nodo_id || ancestros.includes(f.nodo_id))
    .flatMap((f) => {
      const dia = f.cada_anio ? (anio >= Number(f.fecha.slice(0, 4)) ? `${anio}${f.fecha.slice(4)}` : null) : f.fecha.startsWith(String(anio)) ? f.fecha : null;
      if (!dia) return [];
      return [
        {
          id: f.id,
          fecha: dia,
          etiqueta: fechaLarga(dia),
          nombre: f.nombre,
          ambito: f.ambito,
          origen: f.origen,
          estado: f.estado,
          finDeSemana: diaSemana(dia) >= 6,
          cadaAnio: f.cada_anio,
        },
      ];
    })
    .sort((a, b) => a.fecha.localeCompare(b.fecha));
  return (
    <>
      <AppBar title="Festivos" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <nav className={s.navMes} aria-label="Año">
          <Link className={s.botonEnlace} href={`/festivos?anio=${anio - 1}`} aria-label="Año anterior">
            <ChevronLeft aria-hidden="true" />
          </Link>
          <h2>{anio}</h2>
          <Link className={s.botonEnlace} href={`/festivos?anio=${anio + 1}`} aria-label="Año siguiente">
            <ChevronRight aria-hidden="true" />
          </Link>
        </nav>
        <p className={s.suave}>Un festivo cambia la cobertura del día. Los del calendario público llegan solos y cuentan desde que llegan; quien define la cobertura los revisa.</p>
        <EditorFestivos
          anio={anio}
          lugar={`${lugar?.nombre ?? u.nombre}${region ? `, ${region}` : ''}`}
          region={region || 'la región'}
          fuente={FUENTE_FESTIVOS}
          festivos={lista}
          puedeRevisar={puede.data === true}
          entidad={ctx.persona!.entidadId}
          nodo={lugar?.id ?? u.nodoId}
        />
      </main>
    </>
  );
}
