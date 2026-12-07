import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppBar } from '@/componentes/AppBar';
import { ListaEquipo } from '@/componentes/Equipo';
import { contexto, mesActual, textoUnidad } from '@/lib/datos';
import { leerEquipo } from '@/lib/equipo';
import { claveMes, leerMes, mesSiguiente } from '@/lib/fechas';
import { horas } from '@/lib/formato';
import { NOMBRE_PERIODO } from '@/lib/horas';
import { MESES } from '@/lib/planilla';
import s from '../app.module.css';

export const metadata: Metadata = { title: 'Equipo y horas · Relevo' };

// El equipo (S16): cada persona de la unidad con sus horas del mes y su saldo del año. Para quien gestiona.
export default async function Equipo({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const ctx = (await contexto())!;
  if (!ctx.gestiona) redirect('/mi-horario');
  const u = ctx.unidad!;
  const { anio, mes } = leerMes((await searchParams).mes) ?? mesActual(u.zona);
  const antes = mesSiguiente(anio, mes, -1);
  const despues = mesSiguiente(anio, mes, 1);
  const { personas, corte } = await leerEquipo(ctx, anio, mes);
  const nombreMes = MESES[mes - 1];
  return (
    <>
      <AppBar title="Equipo y horas" subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <nav className={s.navMes} aria-label="Mes">
          <Link className={s.botonEnlace} href={`/equipo?mes=${claveMes(antes.anio, antes.mes)}`} aria-label="Mes anterior">
            <ChevronLeft aria-hidden="true" />
          </Link>
          <h2>
            {nombreMes.charAt(0).toLocaleUpperCase('es-ES') + nombreMes.slice(1)} de {anio}
          </h2>
          <Link className={s.botonEnlace} href={`/equipo?mes=${claveMes(despues.anio, despues.mes)}`} aria-label="Mes siguiente">
            <ChevronRight aria-hidden="true" />
          </Link>
        </nav>
        <p className={s.suave}>
          Asignadas son las horas publicadas o hechas del mes, con el pase de guardia; realizadas, las que ya terminaron. Entra en cada persona para ver su año, apuntar horas o pagarlas como extra.
        </p>
        <ListaEquipo
          mes={nombreMes}
          corte={corte}
          href={(id) => `/equipo/${id}?anio=${anio}`}
          personas={personas.map((p) => ({
            id: p.id,
            nombre: p.nombre,
            jornada: p.contrato?.jornada_minutos ? `Jornada: ${horas(p.contrato.jornada_minutos)} ${NOMBRE_PERIODO[p.contrato.jornada_periodo]}` : 'Sin jornada puesta',
            asignadas: p.asignadas,
            realizadas: p.realizadas,
            jornadaMes: p.jornada,
            saldo: p.saldo,
          }))}
        />
      </main>
    </>
  );
}
