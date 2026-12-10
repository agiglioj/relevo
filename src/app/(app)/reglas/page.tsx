import type { Metadata } from 'next';
import type { ReglaVista } from '@/componentes/Reglas';
import { exigirUnidad, leerPersonas, leerTipos } from '@/lib/datos';
import { fechaConAnio, hoy } from '@/lib/fechas';
import { COLUMNAS_REGLA, textoDoble, type FilaDoble, type FilaRegla } from '@/lib/reglas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import { EditorReglas } from './EditorReglas';
import s from '../app.module.css';
import { Barra } from '../Barra';

export const metadata: Metadata = { title: 'Reglas · Relevo' };

function vigencia(desde: string | null, hasta: string | null): string | null {
  if (desde && hasta) return `Del ${fechaConAnio(desde)} al ${fechaConAnio(hasta)}`;
  if (desde) return `Desde el ${fechaConAnio(desde)}`;
  if (hasta) return `Hasta el ${fechaConAnio(hasta)}`;
  return null;
}

// Reglas (S18): las que valen en la unidad, vengan de ella o de más arriba, y la guardia doble de
// su cobertura. Quien configura la unidad crea y cambia las reglas; quien define la cobertura, la
// guardia doble; el resto las ve. Las reglas de una persona solo las ven ella y quien gestiona.
export default async function Reglas() {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  const sb = await clienteServidor();
  const hoyU = hoy(u.zona);
  const [{ data: filas }, { data: nodos }, { data: estamentos }, tipos, personas, { data: contratos }, { data: coberturas }, { data: cobertura }] =
    await Promise.all([
      sb.from('reglas').select(COLUMNAS_REGLA).order('created_at'),
      sb.from('nodos').select('id,padre_id,nombre'),
      sb.from('estamentos').select('id,nombre'),
      leerTipos(sb, u),
      leerPersonas(sb),
      sb.from('contratos').select('persona_id').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId),
      sb
        .from('coberturas')
        .select('tipo_turno_id,clase,requeridas,tope,sin_tope,reemplaza_tipo_id,vigente_desde,vigente_hasta')
        .eq('nodo_id', u.nodoId)
        .eq('estamento_id', u.estamentoId),
      sb.rpc('puede', { p_capacidad: 'cobertura', p_nodo: u.nodoId, p_estamento: u.estamentoId }),
    ]);
  const todos = nodos ?? [];
  const ancestros: string[] = [];
  for (let n: string | null = u.nodoId; n; n = todos.find((x) => x.id === n)?.padre_id ?? null) ancestros.push(n);
  const nombreEstamento = (id: string | null) => (id ? ((estamentos ?? []).find((e) => e.id === id)?.nombre ?? 'un estamento') : null);
  const nombrePersona = (id: string) => {
    const p = personas.find((x) => x.id === id);
    return p ? nombreCompleto(p) : 'Alguien';
  };
  const sigla = (id: string) => tipos.find((t) => t.id === id)?.sigla ?? '?';

  const vigentes: FilaDoble[] = (coberturas ?? [])
    .filter((c) => (!c.vigente_desde || c.vigente_desde <= hoyU) && (!c.vigente_hasta || c.vigente_hasta >= hoyU))
    .map((c) => ({
      tipo: c.tipo_turno_id as string,
      clase: (c.clase as FilaDoble['clase']) ?? null,
      requeridas: c.requeridas as number,
      tope: (c.tope as number | null) ?? null,
      sinTope: c.sin_tope === true,
      reemplaza: (c.reemplaza_tipo_id as string | null) ?? null,
    }));
  const programada = (coberturas ?? [])
    .map((c) => c.vigente_desde as string | null)
    .filter((d): d is string => !!d && d > hoyU)
    .sort()[0];

  const reglas = ((filas ?? []) as FilaRegla[]).filter(
    (x) =>
      ancestros.includes(x.nodo_id) &&
      (!x.estamento_id || x.estamento_id === u.estamentoId) &&
      (!x.persona_id || ctx.gestiona || x.persona_id === ctx.persona?.id),
  );
  const vistas: ReglaVista[] = reglas.map((x) => {
    const est = nombreEstamento(x.estamento_id);
    const lugar = x.nodo_id === u.nodoId ? 'En esta unidad' : `En ${todos.find((n) => n.id === x.nodo_id)?.nombre ?? 'el centro'}`;
    const tipo = x.valores.tipo_turno_id;
    return {
      id: x.id,
      clave: x.clave,
      minutos: x.valores.minutos ?? 0,
      veces: x.valores.veces,
      valorado: x.valores.valorado,
      persona: x.persona_id ? nombrePersona(x.persona_id) : undefined,
      sigla: tipo ? sigla(tipo) : undefined,
      doble: x.clave === 'acompanado' && tipo ? textoDoble(tipo, vigentes, sigla) : null,
      dureza: x.dureza,
      compensable: x.compensable,
      fuente: x.fuente,
      vigencia: vigencia(x.vigente_desde, x.vigente_hasta),
      activa: x.activa,
      donde:
        x.clave !== 'acompanado' && x.persona_id
          ? `${lugar}, para ${nombrePersona(x.persona_id)}`
          : `${lugar}, ${est ? `para ${est}` : 'para todos los estamentos'}`,
      editable: ctx.configura && x.nodo_id === u.nodoId,
    };
  });

  const ids = new Set((contratos ?? []).map((k) => k.persona_id as string));
  const equipo = personas
    .filter((p) => ids.has(p.id) && p.activo)
    .map((p) => ({ id: p.id, nombre: nombreCompleto(p) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  return (
    <>
      <Barra title="Reglas" />
      <main className={s.contenido}>
        <p className={s.suave}>
          Las reglas se revisan al publicar el cuadrante y en cada cambio. Una que bloquea no deja hacerlo; una que pide motivo deja hacerlo con un motivo, que queda registrado.
        </p>
        <EditorReglas
          reglas={vistas}
          filas={reglas.filter((x) => x.nodo_id === u.nodoId)}
          puede={ctx.configura}
          entidad={ctx.persona.entidadId}
          nodo={u.nodoId}
          estamento={u.estamentoId}
          nombreEstamento={u.estamento}
          equipo={equipo}
          tipos={tipos
            .filter((t) => t.activo)
            .map((t) => ({ id: t.id, sigla: t.sigla, color: t.color, nombre: t.nombre, inicio: t.inicio_local.slice(0, 5), minutos: t.minutos }))}
          cobertura={vigentes}
          puedeDoble={cobertura === true && !programada}
          avisoDoble={cobertura === true && programada ? `Hay una cobertura nueva desde el ${fechaConAnio(programada)}; la guardia doble se cambia cuando empiece.` : undefined}
        />
      </main>
    </>
  );
}
