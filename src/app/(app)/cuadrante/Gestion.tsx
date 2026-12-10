'use client';

// Lo que hace quien gestiona en el cuadrante: generar la propuesta del mes o quitarla para
// generarla de nuevo (hasta que se valide), publicar lo que queda en borrador (con el motivo de
// cada persona de más, si la base lo pide), ver lo que falta o sobra y validar el mes. En una
// unidad que reparte guardias según lo que pide cada uno, la propuesta la sugiere el generador.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarCog, Send, Trash2 } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { TextArea } from '@/componentes/Field';
import { ValidarMes } from '@/componentes/Planilla';
import { claveMes, fechaCorta, MESES } from '@/lib/fechas';
import type { RespuestaSugerencia } from '@/lib/generador';
import { type EstadoMes } from '@/lib/planilla';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export interface AvisoCobertura {
  fecha: string;
  texto: string;
}

interface Exceso {
  fecha: string;
  detalle: string;
  sobrantes: string[];
}

export function Gestion(p: {
  nodo: string;
  estamento: string;
  anio: number;
  mes: number;
  desde: string;
  hasta: string;
  borradores: number;
  publicados: number;
  estado: EstadoMes;
  validacionId: string | null;
  puedeValidar: boolean;
  avisos: AvisoCobertura[];
  festivosSinRevisar: number;
  /** Hasta validar el mes: desde qué día se genera (hoy, si el mes ya empezó) y si hay turnos que quitar. */
  propuesta: { desde: string; hayTurnos: boolean } | null;
  /** Si la unidad reparte guardias según lo que pide cada uno: lo pedido para el mes frente a lo que hace falta. */
  sugerir: { empezado: boolean; piden: number; min: number; max: number; hacenFalta: number } | null;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<'' | 'publicar' | 'validar' | 'quitar' | 'generar' | 'eliminar' | 'sugerir'>('');
  const [sugerencia, setSugerencia] = useState<RespuestaSugerencia | null>(null);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [excesos, setExcesos] = useState<Exceso[] | null>(null);
  const [motivos, setMotivos] = useState<Record<string, string>>({});
  const [reglas, setReglas] = useState<string | null>(null);
  const [motivoRegla, setMotivoRegla] = useState('');
  const nombre = MESES[p.mes - 1];
  const sb = clienteNavegador();

  async function publicar(forzar = false, motivo?: string) {
    setOcupado('publicar');
    setError('');
    setHecho('');
    const { data, error: err } = await sb.rpc('publicar_turnos', {
      p_nodo: p.nodo,
      p_estamento: p.estamento,
      p_desde: p.desde,
      p_hasta: p.hasta,
      p_forzar: forzar,
      p_motivo: motivo ?? undefined,
    });
    setOcupado('');
    if (err) {
      if (err.code === 'RG003') {
        try {
          const lista = JSON.parse(err.details ?? '[]') as Array<{ fecha: string; detalle: string; sobrantes: string[] }>;
          setExcesos(lista.map((x) => ({ fecha: String(x.fecha), detalle: x.detalle, sobrantes: x.sobrantes ?? [] })));
        } catch {
          setError(err.message);
        }
        return;
      }
      if (err.code === 'RG002') {
        setReglas(err.message);
        return;
      }
      setError(err.message);
      return;
    }
    setHecho(`Publicado: ${data} turnos. El equipo ya los ve y a cada uno le llega un aviso.`);
    router.refresh();
  }

  async function justificarYPublicar() {
    if (!excesos) return;
    const turnos = excesos.flatMap((x) => x.sobrantes);
    if (turnos.some((t) => (motivos[t] ?? '').trim().length < 3)) {
      setError('Escribe el motivo de cada persona de más (al menos tres letras).');
      return;
    }
    setOcupado('publicar');
    for (const t of turnos) {
      const { error: err } = await sb.rpc('justificar_exceso', { p_turno: t, p_motivo: motivos[t].trim() });
      if (err) {
        setOcupado('');
        setError(err.message);
        return;
      }
    }
    setExcesos(null);
    await publicar();
  }

  async function generar() {
    if (!p.propuesta) return;
    setOcupado('generar');
    setError('');
    setHecho('');
    const { data, error: err } = await sb.rpc('generar_cuadrante', { p_nodo: p.nodo, p_estamento: p.estamento, p_desde: p.propuesta.desde, p_hasta: p.hasta });
    setOcupado('');
    if (err) {
      setError(err.message);
      return;
    }
    const r = (data ?? {}) as { fijos?: { creados?: number }; secuencias?: number; sin_cubrir?: number };
    const puestos = Number(r.fijos?.creados ?? 0) + Number(r.secuencias ?? 0);
    const huecos = Number(r.sin_cubrir ?? 0);
    const turnos = (k: number) => (k === 1 ? '1 turno' : `${k} turnos`);
    setHecho(
      puestos + huecos === 0
        ? `La propuesta de ${nombre} ya estaba completa: no quedaba nada que generar.`
        : `Propuesta de ${nombre}: ${turnos(puestos)} en borrador${huecos ? ` y ${huecos === 1 ? '1 sin cubrir' : `${huecos} sin cubrir`}, que se asignan con un clic` : ''}. Revísala y publícala cuando esté bien.`,
    );
    router.refresh();
  }

  async function sugerir() {
    setOcupado('sugerir');
    setError('');
    setHecho('');
    setSugerencia(null);
    try {
      const res = await fetch('/api/sugerencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mes: claveMes(p.anio, p.mes) }),
      });
      const cuerpo = await res.json();
      if (!res.ok) throw new Error(cuerpo.error ?? 'No se pudo sugerir la propuesta.');
      setSugerencia(cuerpo as RespuestaSugerencia);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo sugerir la propuesta.');
    } finally {
      setOcupado('');
    }
  }

  async function eliminar() {
    setOcupado('eliminar');
    setError('');
    setHecho('');
    setSugerencia(null);
    const { data, error: err } = await sb.rpc('eliminar_propuesta', { p_nodo: p.nodo, p_estamento: p.estamento, p_ejercicio: p.anio, p_periodo: p.mes });
    setOcupado('');
    setConfirmarEliminar(false);
    if (err) {
      setError(err.message);
      return;
    }
    const n = Number(data ?? 0);
    setHecho(
      n === 0
        ? `No quedaba ningún turno de ${nombre} por quitar.`
        : `Propuesta de ${nombre} eliminada: ${n === 1 ? 'sale 1 turno' : `salen ${n} turnos`} del cuadrante. Ya puedes generarla de nuevo.`,
    );
    router.refresh();
  }

  async function validar() {
    setOcupado('validar');
    setError('');
    const { error: err } = await sb.rpc('validar_mes', { p_nodo: p.nodo, p_estamento: p.estamento, p_ejercicio: p.anio, p_periodo: p.mes });
    setOcupado('');
    if (err) setError(err.message);
    else router.refresh();
  }

  async function quitar() {
    if (!p.validacionId) return;
    setOcupado('quitar');
    setError('');
    const { error: err } = await sb.from('validaciones').delete().eq('id', p.validacionId);
    setOcupado('');
    if (err) setError(err.message);
    else router.refresh();
  }

  return (
    <section className={`${s.seccion} no-imprimir`} aria-label="Gestión del cuadrante">
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      {sugerencia ? <ResultadoSugerencia r={sugerencia} mes={nombre} /> : null}
      {p.propuesta && p.sugerir ? (
        <div className={s.detalle}>
          {p.sugerir.empezado ? (
            <p className={s.suave}>
              {nombre[0].toUpperCase() + nombre.slice(1)} ya empezó: sus guardias se cambian a mano, turno a turno.
            </p>
          ) : (
            <>
              <p className={s.suave}>
                Propuesta de {nombre}: reparte las guardias entre quienes las pidieron, dentro de su mínimo y su máximo, con los descansos y las ausencias, y deja de mañana a los
                demás. Hasta validar el mes, se puede eliminar y volver a sugerir.
              </p>
              <p className={s.texto}>
                {p.sugerir.piden === 0 ? (
                  <>
                    Nadie ha pedido guardias para {nombre} todavía: cada uno lo deja en <Link href={`/guardias?mes=${claveMes(p.anio, p.mes)}`}>Guardias del mes</Link>.
                  </>
                ) : (
                  <>
                    Para {nombre} {p.sugerir.piden === 1 ? 'pide guardias 1 persona' : `piden guardias ${p.sugerir.piden} personas`}:{' '}
                    {p.sugerir.min === p.sugerir.max ? p.sugerir.max : `entre ${p.sugerir.min} y ${p.sugerir.max}`} en total, y hacen falta {p.sugerir.hacenFalta}.
                    {p.sugerir.max < p.sugerir.hacenFalta ? ` No alcanza: quedarán ${p.sugerir.hacenFalta - p.sugerir.max} sin cubrir.` : ''}{' '}
                    <Link href={`/guardias?mes=${claveMes(p.anio, p.mes)}`}>Ver lo que pide cada uno</Link>.
                  </>
                )}
              </p>
            </>
          )}
          <div className={s.acciones}>
            {p.sugerir.empezado ? null : (
              <Button size="sm" icon={<CalendarCog aria-hidden="true" />} loading={ocupado === 'sugerir'} disabled={p.sugerir.piden === 0} onClick={sugerir}>
                Sugerir distribución
              </Button>
            )}
            {p.propuesta.hayTurnos ? (
              <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden="true" />} onClick={() => setConfirmarEliminar(true)}>
                Eliminar propuesta
              </Button>
            ) : null}
          </div>
          {ocupado === 'sugerir' ? (
            <p className={s.suave} role="status">
              Buscando el reparto: puede tardar hasta medio minuto.
            </p>
          ) : null}
        </div>
      ) : p.propuesta ? (
        <div className={s.detalle}>
          <p className={s.suave}>
            Propuesta de {nombre}: se genera con los fijos y las secuencias, y lo que nadie cubre queda «Sin cubrir» para asignarlo con un clic. Hasta validar el mes, se puede eliminar y generar de nuevo.
          </p>
          <div className={s.acciones}>
            <Button size="sm" icon={<CalendarCog aria-hidden="true" />} loading={ocupado === 'generar'} onClick={generar}>
              Generar propuesta
            </Button>
            {p.propuesta.hayTurnos ? (
              <Button size="sm" variant="ghost" icon={<Trash2 aria-hidden="true" />} onClick={() => setConfirmarEliminar(true)}>
                Eliminar propuesta
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {p.borradores > 0 ? (
        <Banner
          tone="warning"
          title={`${p.borradores === 1 ? 'Queda 1 turno' : `Quedan ${p.borradores} turnos`} en borrador en ${nombre}`}
          actions={
            <Button variant="primary" size="sm" icon={<Send aria-hidden="true" />} loading={ocupado === 'publicar'} onClick={() => publicar()}>
              Publicar {nombre}
            </Button>
          }
        >
          El equipo no los ve hasta que los publiques. Al publicar, a cada persona le llega un aviso.
        </Banner>
      ) : null}
      {p.puedeValidar && p.publicados > 0 && (p.borradores === 0 || p.estado.tipo === 'validado') ? (
        <ValidarMes
          mes={p.mes}
          anio={p.anio}
          estado={p.estado}
          borradores={p.borradores}
          validando={ocupado === 'validar'}
          onValidar={validar}
          onQuitar={quitar}
          onVerBorradores={() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })}
        />
      ) : null}
      {p.avisos.length ? (
        <Banner tone="warning" title={`Cobertura: ${p.avisos.length === 1 ? 'un aviso' : `${p.avisos.length} avisos`} en ${nombre}`}>
          <ul className={s.avisosCobertura}>
            {p.avisos.slice(0, 12).map((a, i) => (
              <li key={i}>{a.texto}</li>
            ))}
            {p.avisos.length > 12 ? <li>Y {p.avisos.length - 12} más.</li> : null}
          </ul>
        </Banner>
      ) : null}
      {p.festivosSinRevisar > 0 ? (
        <Banner tone="info" title={`${p.festivosSinRevisar === 1 ? 'Un festivo' : `${p.festivosSinRevisar} festivos`} de ${nombre} sin revisar`}>
          Llegaron del calendario público y ya cuentan. Revísalos en <a href={`/festivos?anio=${p.anio}`}>Festivos</a>.
        </Banner>
      ) : null}

      <Dialog
        open={confirmarEliminar}
        onOpenChange={setConfirmarEliminar}
        title={`¿Eliminar la propuesta de ${nombre}?`}
        description={`Salen del cuadrante los turnos de ${nombre} que todavía no empezaron, también los publicados. No se avisa a nadie: sin validar, el mes todavía es una propuesta. Después puedes generarla de nuevo.`}
        footer={
          <>
            <Button onClick={() => setConfirmarEliminar(false)}>Cancelar</Button>
            <Button variant="danger" loading={ocupado === 'eliminar'} onClick={eliminar}>
              Eliminar propuesta
            </Button>
          </>
        }
      />

      <Dialog
        open={!!excesos}
        onOpenChange={(abierto) => !abierto && setExcesos(null)}
        title="Hay personas de más"
        description="Para publicar, escribe por qué va cada una (un refuerzo, una formación). Lo ve todo el equipo: nunca datos de salud."
        footer={
          <>
            <Button onClick={() => setExcesos(null)}>Cancelar</Button>
            <Button variant="primary" loading={ocupado === 'publicar'} onClick={justificarYPublicar}>
              Guardar y publicar
            </Button>
          </>
        }
      >
        <div className={s.detalle}>
          {(excesos ?? []).map((x) => (
            <div key={x.fecha + x.detalle} className={s.detalle}>
              <p className={s.texto}>{x.detalle}</p>
              {x.sobrantes.map((t, i) => (
                <TextArea
                  key={t}
                  label={x.sobrantes.length > 1 ? `Motivo ${i + 1}` : 'Motivo'}
                  rows={2}
                  value={motivos[t] ?? ''}
                  onChange={(e) => setMotivos((m) => ({ ...m, [t]: e.target.value }))}
                />
              ))}
            </div>
          ))}
        </div>
      </Dialog>

      <Dialog
        open={!!reglas}
        onOpenChange={(abierto) => !abierto && setReglas(null)}
        title="Se incumple una regla"
        description={reglas ?? ''}
        footer={
          <>
            <Button onClick={() => setReglas(null)}>Cancelar</Button>
            <Button
              variant="primary"
              loading={ocupado === 'publicar'}
              onClick={() => {
                if (motivoRegla.trim().length < 3) {
                  setError('Escribe el motivo para publicar igualmente.');
                  return;
                }
                setReglas(null);
                void publicar(true, motivoRegla.trim());
              }}
            >
              Publicar igualmente
            </Button>
          </>
        }
      >
        <TextArea label="Motivo" hint="Queda registrado con tu nombre." rows={2} value={motivoRegla} onChange={(e) => setMotivoRegla(e.target.value)} />
      </Dialog>
    </section>
  );
}

/** Lo que dejó el generador: cuántos turnos, y lo que no pudo cumplir. */
function ResultadoSugerencia({ r, mes }: { r: RespuestaSugerencia; mes: string }) {
  const avisos: string[] = [];
  if (r.sinCubrir > 0) avisos.push(r.sinCubrir === 1 ? 'Queda 1 guardia sin cubrir: nadie más podía hacerla.' : `Quedan ${r.sinCubrir} guardias sin cubrir: nadie más podía hacerlas.`);
  for (const b of r.bajoMinimo) avisos.push(`${b.nombre} queda con ${b.guardias} ${b.guardias === 1 ? 'guardia' : 'guardias'}, por debajo de las ${b.minimo} que pidió como mínimo.`);
  if (r.mananaCorta.length) {
    const minimo = r.mananaCorta[0].minimo;
    const dias = r.mananaCorta.map((x) => `${fechaCorta(x.fecha)} (${x.hay})`).join(', ');
    avisos.push(`Mañanas con menos de ${minimo}: ${dias}.`);
  }
  const titulo = `Propuesta de ${mes} en borrador: ${r.guardias} ${r.guardias === 1 ? 'guardia' : 'guardias'} y ${r.mananas} ${r.mananas === 1 ? 'mañana' : 'mañanas'}`;
  return (
    <Banner tone={avisos.length ? 'warning' : 'success'} title={titulo} live>
      {avisos.length ? (
        <ul className={s.avisosCobertura}>
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      ) : (
        'Todas las guardias quedan cubiertas, cada uno dentro de lo que pidió y con las mañanas completas. Revísala y publícala cuando esté bien.'
      )}
    </Banner>
  );
}
