import type { Metadata } from 'next';
import { CalendarRange } from 'lucide-react';
import { EmptyState } from '@/componentes/Banner';
import type { FilaPeticionEquipo } from '@/componentes/Guardias';
import { exigirUnidad, leerPersonas, leerTipos, mesActual, type FilaCobertura } from '@/lib/datos';
import { fechaCorta, hoy, leerMes, MESES, mesSiguiente, primerDia, textoPeriodo, ultimoDia } from '@/lib/fechas';
import {
  diasDeReduccion,
  equipoDelMes,
  guardiasQueHacenFalta,
  peticionesDelAnio,
  pideLoMismoCadaMes,
  primerMesAnual,
  reduccionesEntre,
  resumenPeticiones,
} from '@/lib/guardias';
import { clienteServidor } from '@/lib/supabase/servidor';
import { NavMes } from '../NavMes';
import { LoDelEquipo, LoMio } from './GuardiasCliente';
import s from '../app.module.css';
import { Barra } from '../Barra';

export const metadata: Metadata = { title: 'Guardias del mes · Relevo' };

/** «lun 4, mar 5 y lun 11» */
function listaDias(dias: string[]): string {
  const t = dias.map((d) => fechaCorta(d).replace(/ \w+$/, ''));
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : (t[0] ?? '');
}

// Guardias del mes (S21): en una unidad que reparte las guardias según lo que pide cada uno, cada
// persona deja su mínimo y su máximo del mes y su reducción de jornada. Quien gestiona ve lo que
// pide el equipo frente a lo que hace falta, y lo cambia por quien no lo ha dejado.
export default async function Guardias({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  const ahora = mesActual(u.zona);
  const { anio, mes } = leerMes((await searchParams).mes) ?? mesSiguiente(ahora.anio, ahora.mes);
  const nombreMes = MESES[mes - 1];
  const sb = await clienteServidor();
  const tipos = await leerTipos(sb, u);
  const deGuardia = new Set(tipos.filter((t) => t.guardia && t.activo).map((t) => t.id));
  if (!deGuardia.size) {
    return (
      <>
        <Barra title="Guardias del mes" />
        <main className={s.contenido}>
          <EmptyState icon={<CalendarRange />} title="Aquí las guardias no se piden">
            En esta unidad las guardias salen de los fijos y las secuencias del cuadrante, no de lo que pide cada uno.
          </EmptyState>
        </main>
      </>
    );
  }
  const p = primerDia(anio, mes);
  const f = ultimoDia(anio, mes);
  const yo = ctx.persona.id;
  // Lo anual empieza en el primer mes del año que no ha empezado: no cambia los meses ya en marcha.
  const desdeAnual = primerMesAnual(anio, mes, hoy(u.zona));
  const [personas, delAnio, misReducciones, delMes, dias, cob] = await Promise.all([
    leerPersonas(sb),
    peticionesDelAnio(sb, u, anio),
    reduccionesEntre(sb, primerDia(ahora.anio, ahora.mes), '9999-12-31', yo),
    reduccionesEntre(sb, p, f),
    diasDeReduccion(sb, u.zona, p, f),
    ctx.gestiona ? sb.rpc('cobertura', { p_nodo: u.nodoId, p_estamento: u.estamentoId, p_desde: p, p_hasta: f }) : null,
  ]);
  const equipo = await equipoDelMes(sb, u, personas, p, f);
  const peticiones = delAnio.filter((x) => x.periodo === mes);
  const miReduccion = delMes.find((r) => r.persona_id === yo);
  const estoy = equipo.some((x) => x.id === yo);
  const mia = peticiones.find((x) => x.persona_id === yo);
  const misDias = dias.get(yo) ?? { aprobados: [], pendientes: [] };
  const comun = { entidad: ctx.persona.entidadId, nodo: u.nodoId, estamento: u.estamentoId, anio, mes, nombreMes, desdeAnual };

  let filas: FilaPeticionEquipo[] = [];
  let hacenFalta = 0;
  const resumen = resumenPeticiones(equipo, peticiones);
  if (ctx.gestiona) {
    filas = equipo.map((x) => {
      const pet = peticiones.find((y) => y.persona_id === x.id);
      const red = delMes.find((r) => r.persona_id === x.id);
      const d = dias.get(x.id);
      return {
        id: x.id,
        nombre: x.nombre,
        peticion: pet ? { min: pet.guardias_min, max: pet.guardias_max, nota: pet.nota ?? '' } : null,
        anual: pideLoMismoCadaMes(delAnio, x.id, desdeAnual),
        reduccion: red ? red.porcentaje : null,
        diasReduccion: { aprobados: d?.aprobados.length ?? 0, pendientes: d?.pendientes.length ?? 0 },
      };
    });
    hacenFalta = guardiasQueHacenFalta((cob?.data ?? []) as FilaCobertura[], deGuardia, p, f);
  }

  return (
    <>
      <Barra title="Guardias del mes" />
      <main className={s.contenido}>
        <NavMes ruta="/guardias" anio={anio} mes={mes} />
        <p className={s.suave}>
          Cada uno deja aquí cuántas guardias quiere hacer en el mes, como mínimo y como máximo. Con eso, quien hace el cuadrante pide la propuesta del mes, que reparte las guardias
          dentro de esos límites y con los descansos.
        </p>
        {estoy ? (
          <LoMio
            {...comun}
            persona={yo}
            peticion={mia ? { min: mia.guardias_min, max: mia.guardias_max, nota: mia.nota ?? '' } : null}
            peticionAnual={pideLoMismoCadaMes(delAnio, yo, desdeAnual)}
            reducciones={misReducciones.map((r) => ({ porcentaje: r.porcentaje, periodo: textoPeriodo(r.desde, r.hasta) }))}
            porcentajeMes={miReduccion?.porcentaje ?? 0}
            reduccionAnual={!miReduccion || (miReduccion.hasta === `${anio}-12-31` && miReduccion.desde <= primerDia(anio, desdeAnual))}
            dias={{ aprobados: listaDias(misDias.aprobados), pendientes: listaDias(misDias.pendientes) }}
          />
        ) : null}
        {ctx.gestiona ? <LoDelEquipo {...comun} filas={filas} resumen={resumen} hacenFalta={hacenFalta} /> : null}
      </main>
    </>
  );
}
