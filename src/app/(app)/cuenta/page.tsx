import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Calculator } from 'lucide-react';
import { EmptyState } from '@/componentes/Banner';
import { TablaCuenta, TablaReparto, type FilaCuenta, type FilaReparto } from '@/componentes/Guardias';
import { exigirUnidad, leerPersonas, leerTipos, mesActual } from '@/lib/datos';
import { leerMes, MESES, primerDia, ultimoDia } from '@/lib/fechas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import { NavMes } from '../NavMes';
import s from '../app.module.css';
import { Barra } from '../Barra';

export const metadata: Metadata = { title: 'Cuenta del mes · Relevo' };

const CLASES = ['viernes', 'sabados', 'domingos', 'festivos'] as const;

// Cuenta del mes (S22), para quien gestiona una unidad con jornada ordinaria (la mañana de un
// hospital público): qué fue cada día laborable de cada persona, sus guardias frente a lo que
// pidió, sus módulos y su bolsa de reducción. Debajo, el reparto del año hasta ese mes: los
// viernes, sábados, domingos y festivos de cada uno frente a lo que le toca por sus guardias.
// Cuenta lo previsto: borradores, publicados y hechos.
export default async function Cuenta({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = await exigirUnidad();
  if (!ctx.gestiona) redirect('/mi-horario');
  const u = ctx.unidad;
  const { anio, mes } = leerMes((await searchParams).mes) ?? mesActual(u.zona);
  const nombreMes = MESES[mes - 1];
  const sb = await clienteServidor();
  const tipos = await leerTipos(sb, u);
  if (!tipos.some((t) => t.ordinario && t.activo)) {
    return (
      <>
        <Barra title="Cuenta del mes" />
        <main className={s.contenido}>
          <EmptyState icon={<Calculator />} title="Esta unidad no lleva la cuenta por días">
            La cuenta del mes es para unidades con una jornada ordinaria, como la mañana de un hospital público. Las horas de cada persona están en Equipo y horas.
          </EmptyState>
        </main>
      </>
    );
  }
  const [cuenta, reparto, personas] = await Promise.all([
    sb.rpc('cuenta_mes', { p_nodo: u.nodoId, p_estamento: u.estamentoId, p_ejercicio: anio, p_periodo: mes }),
    sb.rpc('reparto_guardias', { p_nodo: u.nodoId, p_estamento: u.estamentoId, p_desde: primerDia(anio, 1), p_hasta: ultimoDia(anio, mes) }),
    leerPersonas(sb),
  ]);
  if (cuenta.error) throw new Error(cuenta.error.message);
  const nombre = (id: string) => {
    const x = personas.find((y) => y.id === id);
    return x ? nombreCompleto(x) : 'Alguien';
  };
  const filas: FilaCuenta[] = (cuenta.data ?? [])
    .map((c) => ({
      id: c.persona_id,
      nombre: nombre(c.persona_id),
      trabajados: c.trabajados,
      valorados: c.valorados,
      reduccion: c.reduccion,
      ausencias: c.ausencias,
      sinJustificar: c.sin_justificar,
      guardias: c.guardias,
      pidio: c.guardias_max != null ? { min: c.guardias_min ?? 0, max: c.guardias_max } : null,
      otros: c.otros,
      bolsa: c.reduccion_porcentaje != null ? { total: c.reduccion_bolsa, usada: c.reduccion_usada, porcentaje: Number(c.reduccion_porcentaje) } : null,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const laborables = (cuenta.data ?? [])[0]?.laborables ?? 0;
  const sinJustificar = filas.filter((x) => x.sinJustificar > 0);

  // Lo justo de cada uno en cada clase de día: la parte del total que le toca por sus guardias.
  const r = reparto.data ?? [];
  const totalGuardias = r.reduce((n, x) => n + x.guardias, 0);
  const totales = CLASES.map((c) => r.reduce((n, x) => n + x[c], 0));
  const filasReparto: FilaReparto[] = r
    .map((x) => ({
      id: x.persona_id,
      nombre: nombre(x.persona_id),
      guardias: x.guardias,
      clases: CLASES.map((c, i) => ({ hechas: x[c], justo: totalGuardias ? (totales[i] * x.guardias) / totalGuardias : 0 })),
    }))
    .sort((a, b) => b.guardias - a.guardias || a.nombre.localeCompare(b.nombre, 'es'));

  return (
    <>
      <Barra title="Cuenta del mes" />
      <main className={`${s.contenido} ${s.ancho}`}>
        <NavMes ruta="/cuenta" anio={anio} mes={mes} />
        <p className={s.suave}>
          {nombreMes[0].toUpperCase() + nombreMes.slice(1)} tiene {laborables} días laborables. Cada uno es, para cada persona, una mañana trabajada, un descanso tras una guardia
          (cuenta como trabajado), un día de reducción, una ausencia o un día sin justificar. Cuenta lo previsto: también lo que sigue en borrador.
        </p>
        {sinJustificar.length ? (
          <p className={s.texto}>
            Con días sin justificar: {sinJustificar.map((x) => `${x.nombre} (${x.sinJustificar})`).join(', ')}.
          </p>
        ) : null}
        <TablaCuenta filas={filas} mes={nombreMes} />
        <section className={s.seccion} aria-labelledby="reparto">
          <h2 id="reparto" className={s.tituloSeccion}>
            Reparto de {anio}, {mes === 1 ? 'en enero' : `de enero a ${nombreMes}`}
          </h2>
          <p className={s.suave}>
            Las guardias de viernes, sábado, domingo y festivo de cada uno. Debajo, la diferencia con lo que le toca en proporción a sus guardias: quien hace el doble de guardias,
            el doble de sábados. La propuesta de cada mes compensa lo que se lleva del año.
          </p>
          {filasReparto.length ? <TablaReparto filas={filasReparto} desde={`de ${anio} hasta ${nombreMes}`} /> : <p className={s.texto}>Todavía no hay guardias este año.</p>}
        </section>
      </main>
    </>
  );
}
