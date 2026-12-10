import type { Metadata } from 'next';
import Link from 'next/link';
import { FileUp } from 'lucide-react';
import { datosDelMes, exigirUnidad, mesActual, textoUnidad } from '@/lib/datos';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import type { TurnoCambio } from './HojaTurno';
import { PanelCuadrante, type DatosCambios } from './PanelCuadrante';
import { claveMes, fechaConAnio, fechaCorta, hoy, leerMes, primerDia, ultimoDia } from '@/lib/fechas';
import { NavMes } from '../NavMes';
import { Gestion, type AvisoCobertura } from './Gestion';
import s from '../app.module.css';
import { Barra } from '../Barra';

export const metadata: Metadata = { title: 'Cuadrante · Relevo' };

// El cuadrante de la unidad (S02): el calendario del mes, igual que la hoja que se imprime o se
// descarga. Quien gestiona ve también los borradores, lo que falta o sobra, publica y valida.
export default async function Cuadrante({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  const { anio, mes } = leerMes((await searchParams).mes) ?? mesActual(u.zona);
  const datos = await datosDelMes(ctx, anio, mes);
  const siglas = new Map(datos.tipos.map((t) => [t.tipo, t.sigla]));
  const p = primerDia(anio, mes);
  const f = ultimoDia(anio, mes);
  const avisos: AvisoCobertura[] = datos.cobertura
    .filter((c) => c.fecha >= p && c.fecha <= f && (c.falta > 0 || c.de_mas_sin_motivo > 0))
    .map((c) => ({
      fecha: c.fecha,
      texto: `${fechaCorta(c.fecha)}: ${siglas.get(c.tipo_turno_id) ?? 'turno'} ${c.falta > 0 ? `falta ${c.falta}` : `sobra ${c.de_mas_sin_motivo}`}`,
    }));
  // Para los cambios directos: los turnos del mes con sus tramos y quién puede hacerlos.
  let cambios: DatosCambios | null = null;
  const sb = ctx.gestiona ? await clienteServidor() : null;
  if (sb) {
    const { data: contratos } = await sb.from('contratos').select('persona_id').eq('nodo_id', u.nodoId).eq('estamento_id', u.estamentoId);
    const ids = new Set((contratos ?? []).map((k) => k.persona_id as string));
    const tipoDe = new Map(datos.tipos.map((t) => [t.tipo, t]));
    const hoyU = hoy(u.zona);
    cambios = {
      dia: hoyU >= p && hoyU <= f ? hoyU : p,
      zona: u.zona,
      nodo: u.nodoId,
      estamento: u.estamentoId,
      desde: p,
      hasta: f,
      ahora: Date.now(),
      tipos: datos.tipos.map((t) => ({ id: t.tipo, sigla: t.sigla, nombre: t.nombre, horario: `${t.inicio}–${t.fin}` })),
      personas: datos.personas
        .filter((x) => ids.has(x.id) && x.activo)
        .map((x) => ({ id: x.id, nombre: nombreCompleto(x) }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
      // Todos los que pinta el calendario, también los días de otro mes de la primera y la última semana.
      turnos: datos.logicos
        .map((t): TurnoCambio => {
          const tt = tipoDe.get(t.tipo);
          return {
            puesto: t.puesto,
            tipo: t.tipo,
            fecha: t.fecha,
            sigla: tt?.sigla ?? '?',
            color: tt?.color ?? 'gris',
            nombre: tt?.nombre ?? 'Turno',
            partido: t.partido,
            tramos: t.tramos.map((tr) => ({
              id: tr.id,
              personaId: tr.personaId,
              inicioIso: tr.inicioIso,
              finIso: tr.finIso,
              inicio: tr.inicio,
              fin: tr.fin,
              diaSiguiente: tr.diaSiguiente,
              estado: tr.estado,
            })),
          };
        }),
    };
  }
  // Hasta validar el mes se puede generar su propuesta y quitarla; si ya empezó, desde hoy.
  const hoyMes = hoy(u.zona);
  const propuesta =
    ctx.gestiona && datos.estado.tipo !== 'validado' && f >= hoyMes
      ? { desde: hoyMes > p ? hoyMes : p, hayTurnos: datos.logicos.some((t) => t.fecha >= hoyMes && t.fecha >= p && t.fecha <= f) }
      : null;
  // En una unidad que reparte guardias según lo que pide cada uno, lo pedido frente a lo que hace falta.
  const guardias = new Set(datos.filasTipo.filter((t) => t.guardia && t.activo).map((t) => t.id));
  let sugerir: { empezado: boolean; piden: number; min: number; max: number; hacenFalta: number } | null = null;
  if (sb && propuesta && guardias.size) {
    const { data: pedidas } = await sb
      .from('peticiones')
      .select('guardias_min,guardias_max')
      .eq('nodo_id', u.nodoId)
      .eq('estamento_id', u.estamentoId)
      .eq('ejercicio', anio)
      .eq('periodo', mes);
    sugerir = {
      empezado: p <= hoyMes,
      piden: (pedidas ?? []).length,
      min: (pedidas ?? []).reduce((n, x) => n + x.guardias_min, 0),
      max: (pedidas ?? []).reduce((n, x) => n + x.guardias_max, 0),
      hacenFalta: datos.cobertura.filter((c) => c.fecha >= p && c.fecha <= f && guardias.has(c.tipo_turno_id)).reduce((n, c) => n + (c.requeridas ?? 0), 0),
    };
  }
  const festivosSinRevisar = new Set(datos.cobertura.filter((c) => c.fecha >= p && c.fecha <= f && c.festivo_sin_revisar).map((c) => c.fecha)).size;
  return (
    <>
      <Barra title="Cuadrante" className="no-imprimir" />
      <main className={`${s.contenido} ${s.ancho}`}>
        <NavMes
          ruta="/cuadrante"
          anio={anio}
          mes={mes}
          extra={
            ctx.gestiona ? (
              <Link className={s.botonEnlace} href="/cuadrante/importar">
                <FileUp aria-hidden="true" /> Importar planilla
              </Link>
            ) : null
          }
        />
        {ctx.gestiona ? (
          <Gestion
            nodo={u.nodoId}
            estamento={u.estamentoId}
            anio={anio}
            mes={mes}
            desde={p}
            hasta={f}
            borradores={datos.borradores}
            publicados={datos.publicados}
            estado={datos.estado}
            validacionId={datos.validacionId}
            puedeValidar={ctx.valida}
            avisos={avisos}
            festivosSinRevisar={festivosSinRevisar}
            propuesta={propuesta}
            sugerir={sugerir}
          />
        ) : null}
        <PanelCuadrante
          mes={datos.calendario}
          tipos={datos.tipos}
          unidad={textoUnidad(u)}
          generado={fechaConAnio(hoy(u.zona))}
          descarga={`/api/planilla?mes=${claveMes(anio, mes)}`}
          vacio={!datos.logicos.some((t) => t.fecha >= p && t.fecha <= f)}
          gestiona={ctx.gestiona}
          cambios={cambios}
        />
      </main>
    </>
  );
}
