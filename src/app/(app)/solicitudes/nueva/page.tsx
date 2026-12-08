import type { Metadata } from 'next';
import { AppBar } from '@/componentes/AppBar';
import { exigirUnidad, leerPersonas, leerTipos, leerTurnos, textoUnidad } from '@/lib/datos';
import { fechaCorta, hoy, local, sumarDias } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import { NuevaSolicitud, type MiTurno } from './NuevaSolicitud';
import s from '../../app.module.css';

export const metadata: Metadata = { title: 'Pedir un cambio · Relevo' };

// Pedir un cambio (S03): permutar un turno publicado con un compañero, cederlo entero o ceder un
// tramo. El compañero acepta y después lo aprueba el jefe; el cuadrante cambia solo.
export default async function Nueva({ searchParams }: { searchParams: Promise<{ turno?: string; tipo?: string }> }) {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  const yo = ctx.persona.id;
  const sb = await clienteServidor();
  const desde = hoy(u.zona);
  const [filas, tipos, personas, { data: contratos }] = await Promise.all([
    leerTurnos(sb, u, desde, sumarDias(desde, 120)),
    leerTipos(sb, u),
    leerPersonas(sb),
    sb.from('contratos').select('persona_id').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId),
  ]);
  const tipo = new Map(tipos.map((t) => [t.id, t]));
  const ahora = Date.now();
  const futuros = filas.filter((t) => t.estado === 'publicado' && t.persona_id && Date.parse(t.inicio) > ahora);
  const etiqueta = (t: (typeof filas)[number]) => {
    const i = local(t.inicio, u.zona);
    const f = local(t.fin, u.zona);
    return `${fechaCorta(i.fecha)} · ${tipo.get(t.tipo_turno_id)?.sigla ?? 'Turno'} ${i.hora}–${f.hora}${f.fecha > i.fecha ? ' (+1)' : ''}`;
  };
  const misTurnos: MiTurno[] = futuros
    .filter((t) => t.persona_id === yo)
    .map((t) => ({ id: t.id, etiqueta: etiqueta(t), inicioIso: t.inicio, finIso: t.fin, fecha: local(t.inicio, u.zona).fecha }));
  const porPersona = new Map<string, Array<{ id: string; etiqueta: string }>>();
  for (const t of futuros) if (t.persona_id !== yo) porPersona.set(t.persona_id!, [...(porPersona.get(t.persona_id!) ?? []), { id: t.id, etiqueta: etiqueta(t) }]);
  const nombre = (id: string) => {
    const p = personas.find((x) => x.id === id);
    return p ? nombreCompleto(p) : 'Alguien';
  };
  const susTurnos = [...porPersona.entries()].map(([id, turnos]) => ({ persona: nombre(id), turnos })).sort((a, b) => a.persona.localeCompare(b.persona, 'es'));
  // Quien no gestiona solo ve su propio contrato: los compañeros salen también de los turnos de la unidad.
  const ids = new Set([...(contratos ?? []).map((k) => k.persona_id as string), ...filas.map((t) => t.persona_id).filter((x): x is string => !!x)]);
  const companeros = personas
    .filter((p) => ids.has(p.id) && p.id !== yo && p.activo)
    .map((p) => ({ id: p.id, nombre: nombreCompleto(p) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const { turno, tipo: modo } = await searchParams;
  return (
    <>
      <AppBar title="Pedir un cambio" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <p className={s.suave}>Tu compañero recibe la propuesta y la acepta o la rechaza. Después la aprueba el jefe, y el cuadrante cambia solo.</p>
        <NuevaSolicitud
          yo={yo}
          zona={u.zona}
          misTurnos={misTurnos}
          susTurnos={susTurnos}
          companeros={companeros}
          turnoInicial={misTurnos.some((t) => t.id === turno) ? turno! : ''}
          modoInicial={modo === 'ceder' || modo === 'tramo' ? modo : 'permuta'}
        />
      </main>
    </>
  );
}
