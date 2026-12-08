import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { AppBar } from '@/componentes/AppBar';
import { ListaApuntes, TablaHorasAnio } from '@/componentes/Equipo';
import { exigirUnidad, textoUnidad } from '@/lib/datos';
import { fichaHoras } from '@/lib/equipo';
import { fechaConAnio, hoy } from '@/lib/fechas';
import { horas } from '@/lib/formato';
import { NOMBRE_MOVIMIENTO, NOMBRE_PERIODO } from '@/lib/horas';
import { clienteServidor } from '@/lib/supabase/servidor';
import { nombreCompleto } from '@/lib/vista';
import { AccionesFicha } from './AccionesFicha';
import s from '../../app.module.css';

export const metadata: Metadata = { title: 'Ficha de horas · Relevo' };

// La ficha de una persona (S16, S20): su jornada, su año mes a mes y los apuntes del jefe.
export default async function Ficha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ anio?: string }> }) {
  const ctx = await exigirUnidad();
  if (!ctx.gestiona) redirect('/mi-horario');
  const u = ctx.unidad;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const pedido = Number((await searchParams).anio);
  const anio = Number.isInteger(pedido) && pedido > 2000 && pedido < 2100 ? pedido : Number(hoy(u.zona).slice(0, 4));
  const sb = await clienteServidor();
  const ficha = await fichaHoras(sb, ctx, id, anio);
  if (!ficha) notFound();
  const nombre = nombreCompleto(ficha.persona);
  const k = ficha.contrato;
  return (
    <>
      <AppBar title={nombre} subtitle={textoUnidad(u)} />
      <main className={s.contenido}>
        <p>
          <Link className={s.botonEnlace} href="/equipo">
            <ChevronLeft aria-hidden="true" /> Equipo
          </Link>
        </p>

        <section className={s.seccion} aria-labelledby="jornada">
          <h2 id="jornada" className={s.tituloSeccion}>
            Jornada de contrato
          </h2>
          <div className={s.tarjeta}>
            <p className={s.texto}>
              {k?.jornada_minutos ? (
                <>
                  <strong className="num">{horas(k.jornada_minutos)}</strong> {NOMBRE_PERIODO[k.jornada_periodo]}
                </>
              ) : (
                'Sin jornada puesta: no hay con qué comparar sus horas.'
              )}
            </p>
            {k ? (
              <p className={s.suave}>
                Contrato en la unidad desde el {fechaConAnio(k.vigente_desde)}
                {k.vigente_hasta ? ` hasta el ${fechaConAnio(k.vigente_hasta)}` : ''}.
              </p>
            ) : (
              <p className={s.suave}>No tiene contrato en esta unidad.</p>
            )}
          </div>
        </section>

        <AccionesFicha
          persona={{ id, nombre }}
          entidad={ctx.persona.entidadId}
          autor={ctx.persona.id}
          nodo={u.nodoId}
          estamento={u.estamentoId}
          hoy={hoy(u.zona)}
          contrato={k ? { id: k.id, minutos: k.jornada_minutos, periodo: k.jornada_periodo } : null}
          puedeJornada={ctx.configura}
        />

        <section className={s.seccion} aria-labelledby="anio">
          <nav className={s.navMes} aria-label="Año">
            <Link className={s.botonEnlace} href={`/equipo/${id}?anio=${anio - 1}`} aria-label="Año anterior">
              <ChevronLeft aria-hidden="true" />
            </Link>
            <h2 id="anio">Horas de {anio}</h2>
            <Link className={s.botonEnlace} href={`/equipo/${id}?anio=${anio + 1}`} aria-label="Año siguiente">
              <ChevronRight aria-hidden="true" />
            </Link>
          </nav>
          <TablaHorasAnio anio={anio} meses={ficha.meses} saldo={ficha.saldo} corte={ficha.corte} />
        </section>

        <section className={s.seccion} aria-labelledby="apuntes">
          <h2 id="apuntes" className={s.tituloSeccion}>
            Apuntes en el saldo
          </h2>
          <ListaApuntes
            apuntes={ficha.apuntes.map((a) => ({
              id: a.id,
              fecha: fechaConAnio(a.fecha),
              tipo: NOMBRE_MOVIMIENTO[a.tipo],
              concepto: a.motivo,
              autor: a.autor,
              minutos: a.minutos,
            }))}
          />
        </section>
      </main>
    </>
  );
}
