import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AppBar } from '@/componentes/AppBar';
import { exigirUnidad, leerPersonas, leerTipos, textoUnidad } from '@/lib/datos';
import { hoy } from '@/lib/fechas';
import { COLUMNAS_FIJO, fijoDeFila, type FilaFijo } from '@/lib/fijos';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import { EditorSecuencias, type CicloVista, type RotacionVista } from './EditorSecuencias';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Secuencias · Relevo' };

// Secuencias (S19): patrones de turnos que se repiten, quién sigue cada uno desde qué día, los turnos
// fijos de quien tiene un régimen propio y la generación del cuadrante en borrador (primero los fijos,
// después las secuencias), que solo rellena los huecos de la cobertura.
export default async function Secuencias() {
  const ctx = await exigirUnidad();
  if (!ctx.gestiona) redirect('/mi-horario');
  const u = ctx.unidad;
  const sb = await clienteServidor();
  const [tipos, personas, { data: ciclos }, { data: rotaciones }, { data: contratos }, { data: fijos }] = await Promise.all([
    leerTipos(sb, u),
    leerPersonas(sb),
    sb.from('ciclos').select('id,nombre,estamento_id,activo,fin_de_semana').eq('nodo_id', u.nodoId).order('created_at'),
    sb.from('rotaciones').select('id,persona_id,ciclo_id,ancla,desde,hasta').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId).order('desde'),
    sb.from('contratos').select('persona_id').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId),
    sb.from('fijos').select(COLUMNAS_FIJO).eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId).eq('activo', true).order('prioridad').order('created_at'),
  ]);
  const susCiclos = (ciclos ?? []).filter((c) => !c.estamento_id || c.estamento_id === u.estamentoId);
  const { data: pasos } = susCiclos.length
    ? await sb.from('pasos').select('ciclo_id,orden,tipo_turno_id').in('ciclo_id', susCiclos.map((c) => c.id)).order('orden')
    : { data: [] };
  const vistas: CicloVista[] = susCiclos.map((c) => ({
    id: c.id as string,
    nombre: c.nombre as string,
    pasos: (pasos ?? []).filter((p) => p.ciclo_id === c.id).map((p) => (p.tipo_turno_id as string | null) ?? null),
    finDeSemana: (c.fin_de_semana as boolean | null) ?? true,
  }));
  const ids = new Set((contratos ?? []).map((k) => k.persona_id as string));
  const equipo = personas
    .filter((p) => ids.has(p.id) && p.activo)
    .map((p) => ({ id: p.id, nombre: nombreCompleto(p) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const rots: RotacionVista[] = (rotaciones ?? []).map((r) => ({
    id: r.id as string,
    personaId: r.persona_id as string,
    cicloId: r.ciclo_id as string,
    ancla: r.ancla as string,
    desde: r.desde as string,
    hasta: (r.hasta as string | null) ?? null,
  }));
  const hoyU = hoy(u.zona);
  const anio = Number(hoyU.slice(0, 4));
  return (
    <>
      <AppBar title="Secuencias de guardia" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <p className={s.suave}>
          Las rotativas se repiten cada tantos días, como una guardia cada seis; las especiales son las diagonales que no hacen el fin de semana y los días fijos de cada persona, como todos los martes o el primer domingo del mes. Toca una plantilla para añadir otra y abre cualquiera para cambiarla. Con todas se genera el cuadrante en borrador, que solo rellena los huecos de la cobertura: nunca toca lo que ya está puesto ni lo publicado.
        </p>
        <EditorSecuencias
          tipos={tipos.filter((t) => t.activo).map((t) => ({ id: t.id, sigla: t.sigla, color: t.color, nombre: t.nombre }))}
          tiposFijo={tipos
            .filter((t) => t.activo)
            .map((t) => ({ id: t.id, sigla: t.sigla, nombre: t.nombre, inicio: t.inicio_local.slice(0, 5), minutos: t.minutos }))}
          ciclos={vistas}
          rotaciones={rots}
          fijos={((fijos ?? []) as FilaFijo[]).map(fijoDeFila)}
          equipo={equipo}
          configura={ctx.configura}
          entidad={ctx.persona.entidadId}
          nodo={u.nodoId}
          estamento={u.estamentoId}
          hoy={hoyU}
          hastaPorDefecto={hoyU.slice(5, 7) >= '10' ? `${anio + 1}-12-31` : `${anio}-12-31`}
        />
      </main>
    </>
  );
}
