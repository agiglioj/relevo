import type { Metadata } from 'next';
import { AppBar } from '@/componentes/AppBar';
import { Badge } from '@/componentes/Badge';
import { contexto, textoUnidad } from '@/lib/datos';
import { fechaLargaMayuscula, hoy } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { Revisar } from './Revisar';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Festivos · Relevo' };

// Los festivos que cuentan en la unidad un año: los del calendario público (propuestos hasta que
// alguien los revisa), los del centro y los locales, también los que se repiten cada año.
export default async function Festivos({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const ctx = (await contexto())!;
  const u = ctx.unidad!;
  const anioPedido = Number((await searchParams).anio);
  const anio = anioPedido >= 2000 && anioPedido <= 2100 ? anioPedido : Number(hoy(u.zona).slice(0, 4));
  const sb = await clienteServidor();
  const [{ data: nodos }, { data: filas }, puede] = await Promise.all([
    sb.from('nodos').select('id,padre_id'),
    sb.from('festivos').select('id,nodo_id,fecha,nombre,ambito,origen,estado,cada_anio'),
    sb.rpc('puede', { p_capacidad: 'cobertura', p_nodo: u.nodoId, p_estamento: u.estamentoId }),
  ]);
  const ancestros = new Set<string>();
  for (let n: string | null = u.nodoId; n; n = (nodos ?? []).find((x) => x.id === n)?.padre_id ?? null) ancestros.add(n);
  const lista = (filas ?? [])
    .filter((f) => !f.nodo_id || ancestros.has(f.nodo_id))
    .flatMap((f) => {
      if (f.cada_anio) return anio >= Number(f.fecha.slice(0, 4)) ? [{ ...f, dia: `${anio}${f.fecha.slice(4)}` }] : [];
      return f.fecha.startsWith(String(anio)) ? [{ ...f, dia: f.fecha }] : [];
    })
    .sort((a, b) => a.dia.localeCompare(b.dia));
  const ESTADO = { propuesto: { t: 'Sin revisar', tono: 'warning' }, confirmado: { t: 'Confirmado', tono: 'success' }, descartado: { t: 'No se aplica', tono: 'neutral' } } as const;
  return (
    <>
      <AppBar title={`Festivos de ${anio}`} subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <p className={s.suave}>
          Un festivo cambia la cobertura del día. Los del calendario público llegan solos y cuentan desde que llegan; quien define la cobertura los revisa.
        </p>
        <ul className={s.lista}>
          {lista.map((f) => {
            const e = ESTADO[f.estado as keyof typeof ESTADO];
            return (
              <li key={f.id + f.dia} className={s.tarjeta}>
                <div className={s.navMes}>
                  <span>
                    <strong>{fechaLargaMayuscula(f.dia)}</strong>
                    <span className={s.suave}>
                      {' '}
                      · {f.nombre}
                      {f.cada_anio ? ' · cada año' : ''}
                      {f.ambito ? ` · ${f.ambito}` : ' · del centro'}
                    </span>
                  </span>
                  <Badge tone={e.tono}>{e.t}</Badge>
                </div>
                {puede.data === true && f.origen === 'calendario_publico' ? <Revisar id={f.id} estado={f.estado} /> : null}
              </li>
            );
          })}
        </ul>
      </main>
    </>
  );
}
