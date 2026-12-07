import type { Metadata } from 'next';
import { AppBar } from '@/componentes/AppBar';
import { contexto, leerPersonas, leerTipos, leerTurnos, textoUnidad } from '@/lib/datos';
import { fechaCorta, hoy, local, sumarDias } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import { NuevaPermuta } from './NuevaPermuta';
import s from '../../app.module.css';

export const metadata: Metadata = { title: 'Proponer una permuta · Relevo' };

// Proponer una permuta (S03): uno de mis turnos publicados por delante y uno de un compañero.
export default async function Nueva({ searchParams }: { searchParams: Promise<{ turno?: string }> }) {
  const ctx = (await contexto())!;
  const u = ctx.unidad!;
  const yo = ctx.persona!.id;
  const sb = await clienteServidor();
  const desde = hoy(u.zona);
  const [filas, tipos, personas] = await Promise.all([leerTurnos(sb, u, desde, sumarDias(desde, 120)), leerTipos(sb, u), leerPersonas(sb)]);
  const tipo = new Map(tipos.map((t) => [t.id, t]));
  const ahora = Date.now();
  const futuros = filas.filter((t) => t.estado === 'publicado' && t.persona_id && new Date(t.inicio).getTime() > ahora);
  const etiqueta = (t: (typeof filas)[number]) => {
    const i = local(t.inicio, u.zona);
    const f = local(t.fin, u.zona);
    return `${fechaCorta(i.fecha)} · ${tipo.get(t.tipo_turno_id)?.sigla ?? 'Turno'} ${i.hora}–${f.hora}${f.fecha > i.fecha ? ' (+1)' : ''}`;
  };
  const misTurnos = futuros.filter((t) => t.persona_id === yo).map((t) => ({ id: t.id, etiqueta: etiqueta(t) }));
  const porPersona = new Map<string, Array<{ id: string; etiqueta: string }>>();
  for (const t of futuros) if (t.persona_id !== yo) porPersona.set(t.persona_id!, [...(porPersona.get(t.persona_id!) ?? []), { id: t.id, etiqueta: etiqueta(t) }]);
  const susTurnos = [...porPersona.entries()]
    .map(([id, turnos]) => {
      const p = personas.find((x) => x.id === id);
      return { persona: p ? nombreCompleto(p) : 'Alguien', turnos };
    })
    .sort((a, b) => a.persona.localeCompare(b.persona, 'es'));
  const elegido = (await searchParams).turno;
  return (
    <>
      <AppBar title="Proponer una permuta" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <p className={s.suave}>Tu compañero recibe la propuesta y la acepta o la rechaza. Después la aprueba el jefe, y el cuadrante cambia solo.</p>
        <NuevaPermuta misTurnos={misTurnos} susTurnos={susTurnos} mioInicial={misTurnos.some((t) => t.id === elegido) ? elegido! : ''} />
      </main>
    </>
  );
}
