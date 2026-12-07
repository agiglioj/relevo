import type { Metadata } from 'next';
import { AppBar } from '@/componentes/AppBar';
import type { ReglaVista } from '@/componentes/Reglas';
import { contexto, textoUnidad } from '@/lib/datos';
import { fechaConAnio } from '@/lib/fechas';
import { COLUMNAS_REGLA, type FilaRegla } from '@/lib/reglas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { EditorReglas } from './EditorReglas';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Reglas · Relevo' };

function vigencia(desde: string | null, hasta: string | null): string | null {
  if (desde && hasta) return `Del ${fechaConAnio(desde)} al ${fechaConAnio(hasta)}`;
  if (desde) return `Desde el ${fechaConAnio(desde)}`;
  if (hasta) return `Hasta el ${fechaConAnio(hasta)}`;
  return null;
}

// Reglas (S18): las que valen en la unidad, vengan de ella o de más arriba. Quien configura la
// unidad las crea y las cambia; el resto las ve.
export default async function Reglas() {
  const ctx = (await contexto())!;
  const u = ctx.unidad!;
  const sb = await clienteServidor();
  const [{ data: filas }, { data: nodos }, { data: estamentos }] = await Promise.all([
    sb.from('reglas').select(COLUMNAS_REGLA).order('created_at'),
    sb.from('nodos').select('id,padre_id,nombre'),
    sb.from('estamentos').select('id,nombre'),
  ]);
  const todos = nodos ?? [];
  const ancestros: string[] = [];
  for (let n: string | null = u.nodoId; n; n = todos.find((x) => x.id === n)?.padre_id ?? null) ancestros.push(n);
  const nombreEstamento = (id: string | null) => (id ? ((estamentos ?? []).find((e) => e.id === id)?.nombre ?? 'un estamento') : null);
  const reglas = ((filas ?? []) as FilaRegla[]).filter((x) => ancestros.includes(x.nodo_id) && (!x.estamento_id || x.estamento_id === u.estamentoId) && !x.persona_id);
  const vistas: ReglaVista[] = reglas.map((x) => {
    const est = nombreEstamento(x.estamento_id);
    const lugar = x.nodo_id === u.nodoId ? 'En esta unidad' : `En ${todos.find((n) => n.id === x.nodo_id)?.nombre ?? 'el centro'}`;
    return {
      id: x.id,
      clave: x.clave,
      minutos: x.valores.minutos ?? 0,
      dureza: x.dureza,
      compensable: x.compensable,
      fuente: x.fuente,
      vigencia: vigencia(x.vigente_desde, x.vigente_hasta),
      activa: x.activa,
      donde: `${lugar}, ${est ? `para ${est}` : 'para todos los estamentos'}`,
      editable: ctx.configura && x.nodo_id === u.nodoId,
    };
  });
  return (
    <>
      <AppBar title="Reglas" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <p className={s.suave}>
          Las reglas se revisan al publicar el cuadrante y en cada cambio. Una que bloquea no deja hacerlo; una que pide motivo deja hacerlo con un motivo, que queda registrado.
        </p>
        <EditorReglas
          reglas={vistas}
          filas={reglas.filter((x) => x.nodo_id === u.nodoId)}
          puede={ctx.configura}
          entidad={ctx.persona!.entidadId}
          nodo={u.nodoId}
          estamento={u.estamentoId}
          nombreEstamento={u.estamento}
        />
      </main>
    </>
  );
}
