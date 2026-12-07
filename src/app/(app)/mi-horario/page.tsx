import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeftRight } from 'lucide-react';
import { AppBar } from '@/componentes/AppBar';
import { Badge } from '@/componentes/Badge';
import { EmptyState } from '@/componentes/Banner';
import { SaldoHoras } from '@/componentes/SaldoHoras';
import { TarjetaTurno } from '@/componentes/TarjetaTurno';
import { COLUMNAS_TIPO_EXTERNO, etiquetaEvento, textoImporte, tipoExternoDeFila, trozosPorDia, type FilaTipoExterno } from '@/lib/agenda';
import { contexto, datosDelMes, festivosDeLaUnidad, horasDe, leerTurnos, mesActual, textoUnidad } from '@/lib/datos';
import { claveMes, fechaLarga, fechaLargaMayuscula, hoy, leerMes, local, mesSiguiente, rejillaDelMes, sumarDias } from '@/lib/fechas';
import { MESES } from '@/lib/planilla';
import { clienteServidor } from '@/lib/supabase/servidor';
import { textoMovimiento } from '@/lib/horas';
import { duracion, turnosLogicos } from '@/lib/vista';
import { AgendaPersonal } from './AgendaPersonal';
import { MiMes, type DiaMio } from './MiMes';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Mi horario · Relevo' };

// Mi horario (S01): mis turnos del mes, los próximos con lo que puedo hacer con ellos y mis horas.
export default async function MiHorario({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = (await contexto())!;
  const u = ctx.unidad!;
  const yo = ctx.persona!.id;
  const elegido = leerMes((await searchParams).mes) ?? mesActual(u.zona);
  const { anio, mes } = elegido;
  const antes = mesSiguiente(anio, mes, -1);
  const despues = mesSiguiente(anio, mes, 1);
  const sb = await clienteServidor();
  const datos = await datosDelMes(ctx, anio, mes);
  const tiposPorId = new Map(datos.tipos.map((t) => [t.tipo, t]));

  // Mis turnos del mes (también los tramos de una guardia partida) y los próximos 45 días.
  const mios = datos.logicos
    .map((t) => ({ ...t, tramos: t.tramos.filter((tr) => tr.personaId === yo) }))
    .filter((t) => t.tramos.length > 0);
  const hoyU = hoy(u.zona);
  const hastaProximos = sumarDias(hoyU, 45);
  const [proximosFilas, festivosProximos] = await Promise.all([
    leerTurnos(sb, u, hoyU, hastaProximos, yo),
    festivosDeLaUnidad(sb, u, [...new Set([Number(hoyU.slice(0, 4)), Number(hastaProximos.slice(0, 4))])]),
  ]);
  const proximos = turnosLogicos(proximosFilas, u.zona)
    .filter((t) => t.estado !== 'borrador' && t.tramos.some((tr) => new Date(tr.finIso).getTime() > Date.now()))
    .slice(0, 6);

  // Cambios pendientes sobre mis turnos.
  const { data: pendientes } = await sb.from('solicitudes').select('id,tipo,estado').in('estado', ['pendiente_colega', 'pendiente_jefe']);
  const idsPend = (pendientes ?? []).map((p) => p.id);
  const { data: partes } = idsPend.length ? await sb.from('partes').select('solicitud_id,turno_id').in('solicitud_id', idsPend) : { data: [] };
  const conCambio = new Map<string, string>();
  for (const pa of partes ?? []) {
    const sol = (pendientes ?? []).find((p) => p.id === pa.solicitud_id);
    if (sol) conCambio.set(pa.turno_id, sol.estado === 'pendiente_jefe' ? 'Cambio pendiente de aprobar' : 'Cambio pendiente de respuesta');
  }

  const { desde, hasta } = rejillaDelMes(anio, mes);

  // La agenda personal: lo que la persona apuntó fuera de la unidad (solo la ve ella), con sus tipos.
  const limite = [sumarDias(hoyU, 60), hasta].sort().reverse()[0];
  const [{ data: externos }, { data: filasTipos }] = await Promise.all([
    sb
      .from('turnos_externos')
      .select('id,lugar,inicio,fin,nota,importe,moneda,tipo_externo_id')
      .gte('fin', `${[desde, hoyU].sort()[0]}T00:00:00Z`)
      .lt('inicio', `${sumarDias(limite, 1)}T00:00:00Z`)
      .order('inicio')
      .limit(300),
    sb.from('tipos_externos').select(COLUMNAS_TIPO_EXTERNO).order('nombre'),
  ]);
  const tiposFuera = ((filasTipos ?? []) as FilaTipoExterno[]).map(tipoExternoDeFila);
  const agenda = (
    (externos ?? []) as Array<{
      id: string;
      lugar: string;
      inicio: string;
      fin: string;
      nota: string | null;
      importe: number | null;
      moneda: string | null;
      tipo_externo_id: string | null;
    }>
  ).map((e) => {
    const i = local(e.inicio, u.zona);
    const f = local(e.fin, u.zona);
    return {
      id: e.id,
      tipoId: e.tipo_externo_id ?? '',
      lugar: e.lugar,
      fecha: i.fecha,
      hora: i.hora,
      fechaFin: f.fecha,
      horaFin: f.hora,
      nota: e.nota ?? '',
      importe: textoImporte(e.importe, e.moneda),
      moneda: e.moneda ?? 'EUR',
      etiqueta: etiquetaEvento(e.inicio, e.fin, u.zona),
      inicioIso: e.inicio,
      finIso: e.fin,
    };
  });
  // Cada cosa de la agenda en los días que toca: lo de varios días sale en cada uno.
  const agendaPorDia = new Map<string, DiaMio['turnos']>();
  for (const e of agenda) {
    const tipo = tiposFuera.find((x) => x.id === e.tipoId);
    for (const tr of trozosPorDia(e.inicioIso, e.finIso, u.zona)) {
      const lista = agendaPorDia.get(tr.fecha) ?? [];
      lista.push({
        sigla: tipo?.sigla ?? 'Fuera',
        color: tipo?.color ?? 'gris',
        nombre: tipo ? `${tipo.nombre}, ${e.lugar}` : e.lugar,
        pendiente: false,
        inicio: tr.inicio,
        fin: tr.fin,
        diaSiguiente: tr.diaSiguiente,
        borrador: false,
        texto: tr.texto,
      });
      agendaPorDia.set(tr.fecha, lista);
    }
  }
  const semanas: DiaMio[][] = [];
  for (let lunes = desde; lunes <= hasta; lunes = sumarDias(lunes, 7)) {
    const semana: DiaMio[] = [];
    for (let i = 0; i < 7; i++) {
      const fecha = sumarDias(lunes, i);
      const delDia = mios.filter((t) => t.fecha === fecha);
      semana.push({
        fecha,
        dia: Number(fecha.slice(8)),
        etiqueta: fechaLarga(fecha),
        fuera: fecha.slice(0, 7) !== `${anio}-${String(mes).padStart(2, '0')}`,
        hoy: fecha === hoyU,
        festivo: datos.festivos.has(fecha),
        nombreFestivo: datos.festivos.get(fecha),
        turnos: [...delDia.map((t) => {
          const tipo = tiposPorId.get(t.tipo);
          return {
            sigla: tipo?.sigla ?? '?',
            color: tipo?.color ?? 'gris',
            nombre: tipo?.nombre ?? 'Turno',
            pendiente: t.tramos.some((tr) => conCambio.has(tr.id)),
            inicio: t.tramos[0].inicio,
            fin: t.tramos[t.tramos.length - 1].fin,
            diaSiguiente: t.tramos[t.tramos.length - 1].diaSiguiente,
            borrador: t.estado === 'borrador',
          };
        }),
        ...(agendaPorDia.get(fecha) ?? [])],
      });
    }
    semanas.push(semana);
  }

  const horas = await horasDe(sb, yo, anio, mes, datos.logicos, datos.filasTipo, u.zona);
  const estadoMes = datos.estado.tipo === 'validado' ? 'Validado' : datos.estado.tipo === 'tentativo' ? 'Tentativo' : null;
  return (
    <>
      <AppBar title="Mi horario" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <MiMes
          titulo={`${MESES[mes - 1].charAt(0).toLocaleUpperCase('es-ES')}${MESES[mes - 1].slice(1)} de ${anio}`}
          semanas={semanas}
          hoy={hoyU}
          anterior={`/mi-horario?mes=${claveMes(antes.anio, antes.mes)}`}
          siguiente={`/mi-horario?mes=${claveMes(despues.anio, despues.mes)}`}
        />
        {estadoMes ? (
          <p className={s.suave}>
            <Badge tone={estadoMes === 'Validado' ? 'success' : 'neutral'}>{estadoMes}</Badge>{' '}
            {estadoMes === 'Validado' ? 'El jefe validó este mes.' : 'Publicado; puede cambiar hasta que el jefe lo valide.'}
          </p>
        ) : null}

        <section className={s.seccion} aria-labelledby="proximos">
          <h2 id="proximos" className={s.tituloSeccion}>
            Próximos turnos
          </h2>
          {proximos.length ? (
            <ul className={s.lista}>
              {proximos.map((t) => {
                const tipo = tiposPorId.get(t.tipo);
                const mio = t.tramos.find((tr) => tr.personaId === yo) ?? t.tramos[0];
                const fechaTurno = local(mio.inicioIso, u.zona).fecha;
                return (
                  <li key={mio.id}>
                    <TarjetaTurno
                      sigla={tipo?.sigla ?? '?'}
                      color={tipo?.color ?? 'gris'}
                      nombre={tipo?.nombre ?? 'Turno'}
                      fecha={fechaLargaMayuscula(fechaTurno)}
                      festivo={festivosProximos.has(fechaTurno)}
                      inicio={mio.inicio}
                      fin={mio.fin}
                      diaSiguiente={local(mio.finIso, u.zona).fecha > fechaTurno}
                      duracion={duracion(mio.inicioIso, mio.finIso)}
                      lugar={u.nombre}
                      estado={mio.estado}
                      pendiente={conCambio.get(mio.id)}
                      acciones={
                        conCambio.has(mio.id) ? null : (
                          <Link className={s.botonEnlace} href={`/solicitudes/nueva?turno=${mio.id}`}>
                            <ArrowLeftRight aria-hidden="true" /> Pedir un cambio
                          </Link>
                        )
                      }
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={<ArrowLeftRight />} title="No tienes turnos publicados por delante">
              Cuando se publique el cuadrante, tus turnos salen aquí.
            </EmptyState>
          )}
        </section>

        <AgendaPersonal
          hoy={hoyU}
          zona={u.zona}
          tipos={tiposFuera}
          actividades={agenda.filter((e) => Date.parse(e.finIso) > Date.now()).map(({ inicioIso: _i, finIso: _f, ...e }) => e)}
        />

        <SaldoHoras
          titulo={`Horas de ${MESES[mes - 1]}`}
          asignadas={horas.asignadas}
          realizadas={horas.realizadas}
          jornada={horas.jornada}
          acumulado={horas.acumulado}
          corte={horas.corte ?? undefined}
          movimientos={horas.movimientos.map((m) => ({ texto: textoMovimiento(m), minutos: m.minutos }))}
          porTipo={horas.porTipo.map((x) => {
            const tipo = tiposPorId.get(x.tipo);
            return { sigla: tipo?.sigla ?? '?', color: tipo?.color ?? 'gris', nombre: tipo?.nombre ?? 'Turno', minutos: x.minutos };
          })}
        />
      </main>
    </>
  );
}
