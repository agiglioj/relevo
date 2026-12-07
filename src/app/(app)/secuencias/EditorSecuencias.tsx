'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarCog, ChevronRight, Pin, Plus, Repeat, Trash2 } from 'lucide-react';
import { Banner, EmptyState } from '@/componentes/Banner';
import { Button, IconButton } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { SelectField, TextField } from '@/componentes/Field';
import { FormFijo, type FijoGuardado, type TipoFijo } from '@/componentes/Fijos';
import { FormSecuencia, PasosSecuencia, type TipoPaso } from '@/componentes/Secuencias';
import { fechaConAnio, fechaLarga } from '@/lib/fechas';
import { cuandoFijo, parteFijo, type FijoVista } from '@/lib/fijos';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export interface CicloVista {
  id: string;
  nombre: string;
  pasos: Array<string | null>;
}

export interface RotacionVista {
  id: string;
  personaId: string;
  cicloId: string;
  ancla: string;
  desde: string;
  hasta: string | null;
}

function mensaje(texto: string): string {
  if (/rotaciones_sin_solape/.test(texto)) return 'Esa persona ya sigue otra secuencia en esas fechas: termina la otra antes.';
  if (/duplicate key|unique/i.test(texto)) return 'Ya hay una secuencia con ese nombre.';
  if (/row-level security/i.test(texto)) return 'No tienes permiso para cambiar esto.';
  return texto;
}

interface Omitido {
  fecha: string;
  persona: string;
  sigla: string;
  motivo: string;
}

export function EditorSecuencias(p: {
  tipos: TipoPaso[];
  /** Los tipos con su horario, para los turnos fijos. */
  tiposFijo: TipoFijo[];
  ciclos: CicloVista[];
  rotaciones: RotacionVista[];
  fijos: FijoVista[];
  equipo: Array<{ id: string; nombre: string }>;
  configura: boolean;
  entidad: string;
  nodo: string;
  estamento: string;
  hoy: string;
  hastaPorDefecto: string;
}) {
  const router = useRouter();
  const sb = clienteNavegador();
  const [abierto, setAbierto] = useState<'' | 'ciclo' | 'rotacion' | 'fijo'>('');
  const [fijo, setFijo] = useState<FijoVista | null>(null);
  const [omitidos, setOmitidos] = useState<Omitido[]>([]);
  const [ciclo, setCiclo] = useState<CicloVista | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [rot, setRot] = useState({ persona: '', ciclo: '', ancla: p.hoy, hasta: '' });
  const [gen, setGen] = useState({ desde: p.hoy, hasta: p.hastaPorDefecto });
  const [generado, setGenerado] = useState<string>('');
  const nombre = (id: string) => p.equipo.find((x) => x.id === id)?.nombre ?? 'Alguien';
  const nombreCiclo = (id: string) => p.ciclos.find((x) => x.id === id)?.nombre ?? 'una secuencia';

  function abrir(que: 'ciclo' | 'rotacion' | 'fijo', c: CicloVista | null = null, f: FijoVista | null = null) {
    setError('');
    setHecho('');
    setGenerado('');
    setOmitidos([]);
    setCiclo(c);
    setFijo(f);
    setAbierto(que);
  }

  async function guardarFijo(v: FijoGuardado) {
    setEnviando(true);
    setError('');
    const fila = {
      persona_id: v.personaId,
      tipo_turno_id: v.tipoId,
      dia_semana: v.diaSemana,
      semanas: v.semanas,
      desplazamiento: v.desplazamiento,
      desde_hora: v.desdeHora,
      hasta_hora: v.hastaHora,
      prioridad: v.prioridad,
      desde: v.desde,
      hasta: v.hasta,
      nota: v.nota || null,
    };
    const { error: err } = v.id
      ? await sb.from('fijos').update(fila).eq('id', v.id)
      : await sb.from('fijos').insert({ ...fila, entidad_id: p.entidad, nodo_id: p.nodo, estamento_id: p.estamento });
    setEnviando(false);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    setAbierto('');
    setHecho(`Turno fijo de ${nombre(v.personaId)} guardado. Entra en el cuadrante al generar los borradores.`);
    router.refresh();
  }

  async function quitarFijo(f: FijoVista) {
    setEnviando(true);
    setError('');
    const { error: err } = await sb.from('fijos').delete().eq('id', f.id);
    setEnviando(false);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    setAbierto('');
    setHecho(`Turno fijo de ${nombre(f.personaId)} quitado. Lo que ya estaba en el cuadrante sigue ahí.`);
    router.refresh();
  }

  const tipoDe = (id: string) => p.tiposFijo.find((t) => t.id === id);
  const textoFijo = (f: FijoVista) => {
    const t = tipoDe(f.tipoId);
    const parte = parteFijo(f, t);
    return `${cuandoFijo(f)} · ${t?.sigla ?? 'Turno'}${parte ? `, ${parte}` : ''}`;
  };

  async function guardarCiclo(v: { nombre: string; pasos: Array<string | null> }) {
    setEnviando(true);
    setError('');
    let id = ciclo?.id;
    if (!id) {
      const { data, error: err } = await sb.from('ciclos').insert({ entidad_id: p.entidad, nodo_id: p.nodo, estamento_id: p.estamento, nombre: v.nombre }).select('id').single();
      if (err || !data) {
        setEnviando(false);
        setError(mensaje(err?.message ?? 'No se pudo crear.'));
        return;
      }
      id = data.id as string;
    } else {
      const { error: e1 } = await sb.from('ciclos').update({ nombre: v.nombre }).eq('id', id);
      const { error: e2 } = e1 ? { error: e1 } : await sb.from('pasos').delete().eq('ciclo_id', id);
      if (e1 || e2) {
        setEnviando(false);
        setError(mensaje((e1 ?? e2)!.message));
        return;
      }
    }
    const { error: err } = await sb.from('pasos').insert(v.pasos.map((t, i) => ({ entidad_id: p.entidad, ciclo_id: id, orden: i, tipo_turno_id: t })));
    setEnviando(false);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    setAbierto('');
    setHecho('Secuencia guardada.');
    router.refresh();
  }

  async function guardarRotacion() {
    if (!rot.persona || !rot.ciclo || !rot.ancla || (rot.hasta && rot.hasta < rot.ancla)) {
      setError('Elige persona, secuencia y el día en que empieza (y, si la pones, una fecha final posterior).');
      return;
    }
    setEnviando(true);
    setError('');
    const { error: err } = await sb.from('rotaciones').insert({
      entidad_id: p.entidad,
      persona_id: rot.persona,
      ciclo_id: rot.ciclo,
      nodo_id: p.nodo,
      estamento_id: p.estamento,
      ancla: rot.ancla,
      desde: rot.ancla,
      hasta: rot.hasta || null,
    });
    setEnviando(false);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    setAbierto('');
    setHecho(`${nombre(rot.persona)} sigue «${nombreCiclo(rot.ciclo)}» desde el ${fechaConAnio(rot.ancla)}.`);
    setRot({ persona: '', ciclo: '', ancla: p.hoy, hasta: '' });
    router.refresh();
  }

  async function quitarRotacion(id: string) {
    setError('');
    setHecho('');
    const { error: err } = await sb.from('rotaciones').delete().eq('id', id);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    router.refresh();
  }

  async function generar() {
    setEnviando(true);
    setError('');
    setHecho('');
    setGenerado('');
    setOmitidos([]);
    const { data, error: err } = await sb.rpc('generar_cuadrante', { p_nodo: p.nodo, p_estamento: p.estamento, p_desde: gen.desde, p_hasta: gen.hasta });
    setEnviando(false);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    const r = (data ?? {}) as { fijos?: { creados?: number; omitidos?: Omitido[] }; secuencias?: number };
    const deFijos = Number(r.fijos?.creados ?? 0);
    const deSecuencias = Number(r.secuencias ?? 0);
    const n = deFijos + deSecuencias;
    const turnos = (k: number) => (k === 1 ? '1 turno' : `${k} turnos`);
    setGenerado(
      n === 0
        ? 'No quedaba ningún hueco que rellenar en esas fechas.'
        : `Se pusieron ${turnos(n)} en borrador: ${turnos(deFijos)} fijos y ${turnos(deSecuencias)} de las secuencias. Revísalos en el cuadrante y publícalos cuando estén bien.`,
    );
    setOmitidos(r.fijos?.omitidos ?? []);
    router.refresh();
  }

  return (
    <>
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      {error && !abierto ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}

      <section className={s.seccion} aria-labelledby="sec">
        <div className={s.navMes}>
          <h2 id="sec" className={s.tituloSeccion}>
            Secuencias
          </h2>
          {p.configura ? (
            <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" />} onClick={() => abrir('ciclo')}>
              Nueva
            </Button>
          ) : null}
        </div>
        {p.ciclos.length ? (
          <ul className={s.lista}>
            {p.ciclos.map((c) => (
              <li key={c.id} className={s.tarjeta}>
                <div className={s.navMes}>
                  <strong>{c.nombre}</strong>
                  {p.configura ? (
                    <Button size="sm" variant="ghost" onClick={() => abrir('ciclo', c)}>
                      Cambiar
                    </Button>
                  ) : null}
                </div>
                <PasosSecuencia pasos={c.pasos} tipos={p.tipos} />
                <p className={s.suave}>Se repite cada {c.pasos.length === 1 ? 'día' : `${c.pasos.length} días`}.</p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Repeat />} title="Aún no hay secuencias">
            {p.configura ? 'Crea la primera: por ejemplo, una guardia y dos días libres.' : 'Las crea quien configura la unidad.'}
          </EmptyState>
        )}
      </section>

      <section className={s.seccion} aria-labelledby="rot">
        <div className={s.navMes}>
          <h2 id="rot" className={s.tituloSeccion}>
            Quién sigue cada una
          </h2>
          {p.ciclos.length ? (
            <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" />} onClick={() => abrir('rotacion')}>
              Asignar
            </Button>
          ) : null}
        </div>
        {p.rotaciones.length ? (
          <ul className={s.lista}>
            {p.rotaciones.map((r) => (
              <li key={r.id} className={s.tarjeta}>
                <div className={s.navMes}>
                  <span>
                    <strong>{nombre(r.personaId)}</strong> · {nombreCiclo(r.cicloId)}
                  </span>
                  <IconButton label={`Quitar la secuencia de ${nombre(r.personaId)}`} onClick={() => quitarRotacion(r.id)}>
                    <Trash2 aria-hidden="true" />
                  </IconButton>
                </div>
                <p className={s.suave}>
                  Desde el {fechaConAnio(r.desde)}
                  {r.hasta ? ` hasta el ${fechaConAnio(r.hasta)}` : ', sin fecha de fin'}. El primer día de la secuencia le toca el {fechaConAnio(r.ancla)}.
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.suave}>Nadie sigue todavía una secuencia.</p>
        )}
      </section>

      <section className={s.seccion} aria-labelledby="fij">
        <div className={s.navMes}>
          <h2 id="fij" className={s.tituloSeccion}>
            Turnos fijos
          </h2>
          <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" />} onClick={() => abrir('fijo')}>
            Añadir
          </Button>
        </div>
        <p className={s.suave}>
          Lo que alguien hace siempre que se da un día: todos los martes la tarde y la noche de la guardia, el último sábado de cada mes, o el primer y el segundo
          domingo con la preguardia del sábado. Van antes que las secuencias.
        </p>
        {p.fijos.length ? (
          <ul className={s.lista}>
            {p.fijos.map((f) => (
              <li key={f.id}>
                <button type="button" className={`${s.tarjeta} ${s.tarjetaBoton}`} onClick={() => abrir('fijo', null, f)} aria-label={`Abrir el turno fijo de ${nombre(f.personaId)}: ${textoFijo(f)}`}>
                  <strong>{nombre(f.personaId)}</strong>
                  <span>{textoFijo(f)}</span>
                  <span className={s.suave}>
                    Prioridad {f.prioridad} · desde el {fechaConAnio(f.desde)}
                    {f.hasta ? ` hasta el ${fechaConAnio(f.hasta)}` : ''}
                    {f.nota ? ` · ${f.nota}` : ''}
                  </span>
                  <ChevronRight className={s.chevron} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Pin />} title="Sin turnos fijos">
            Añade los de quien tiene un régimen propio, como todos los martes o el último sábado de cada mes.
          </EmptyState>
        )}
      </section>

      <section className={s.seccion} aria-labelledby="gen">
        <h2 id="gen" className={s.tituloSeccion}>
          Generar el cuadrante
        </h2>
        <p className={s.suave}>
          Pone en borrador, día a día, primero los turnos fijos y después los que tocan según las secuencias, solo donde falta gente para la cobertura y nunca
          encima de otro turno de la misma persona ni en sus ausencias aprobadas.
        </p>
        <div className={s.acciones}>
          <TextField label="Desde" type="date" value={gen.desde} onChange={(e) => setGen({ ...gen, desde: e.target.value })} />
          <TextField label="Hasta" type="date" value={gen.hasta} onChange={(e) => setGen({ ...gen, hasta: e.target.value })} />
        </div>
        <div className={s.acciones}>
          <Button variant="primary" icon={<CalendarCog aria-hidden="true" />} loading={enviando && !abierto} disabled={!p.rotaciones.length && !p.fijos.length} onClick={generar}>
            Generar borradores
          </Button>
        </div>
        {generado ? (
          <Banner tone="info" live>
            {generado}{' '}
            <Link href={`/cuadrante?mes=${gen.desde.slice(0, 7)}`}>Ver el cuadrante</Link>
          </Banner>
        ) : null}
        {omitidos.length ? (
          <section className={s.tarjeta} aria-labelledby="omitidos">
            <h3 id="omitidos" className={s.tituloSeccion}>
              {omitidos.length === 1 ? 'Un turno fijo no se puso' : `${omitidos.length} turnos fijos no se pusieron`}
            </h3>
            <ul className={s.lista}>
              {omitidos.slice(0, 20).map((o, i) => (
                <li key={i}>
                  {fechaLarga(o.fecha)}, {o.sigla} de {o.persona}: {o.motivo}.
                </li>
              ))}
            </ul>
            {omitidos.length > 20 ? <p className={s.suave}>Y {omitidos.length - 20} más.</p> : null}
          </section>
        ) : null}
      </section>

      <Dialog open={abierto === 'ciclo'} onOpenChange={(v) => !v && setAbierto('')} title={ciclo ? 'Cambiar la secuencia' : 'Nueva secuencia'} kind="sheet">
        <FormSecuencia
          key={ciclo?.id ?? 'nueva'}
          tipos={p.tipos}
          inicial={{ nombre: ciclo?.nombre ?? '', pasos: ciclo?.pasos ?? [] }}
          enviando={enviando}
          errorServidor={error || undefined}
          onGuardar={guardarCiclo}
        />
      </Dialog>

      <Dialog open={abierto === 'fijo'} onOpenChange={(v) => !v && setAbierto('')} title={fijo ? 'Turno fijo' : 'Nuevo turno fijo'} kind="sheet">
        <FormFijo
          key={fijo?.id ?? 'nuevo'}
          inicial={fijo}
          equipo={p.equipo}
          tipos={p.tiposFijo}
          hoy={p.hoy}
          enviando={enviando}
          errorServidor={error || undefined}
          onGuardar={guardarFijo}
          onQuitar={fijo ? () => void quitarFijo(fijo) : undefined}
        />
      </Dialog>

      <Dialog open={abierto === 'rotacion'} onOpenChange={(v) => !v && setAbierto('')} title="Asignar una secuencia" kind="sheet">
        <form
          className={s.seccion}
          onSubmit={(e) => {
            e.preventDefault();
            void guardarRotacion();
          }}
        >
          {error ? (
            <Banner tone="danger" live>
              {error}
            </Banner>
          ) : null}
          <SelectField label="Persona" required value={rot.persona} onChange={(e) => setRot({ ...rot, persona: e.target.value })}>
            <option value="">Elige a quién</option>
            {p.equipo.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nombre}
              </option>
            ))}
          </SelectField>
          <SelectField label="Secuencia" required value={rot.ciclo} onChange={(e) => setRot({ ...rot, ciclo: e.target.value })}>
            <option value="">Elige cuál</option>
            {p.ciclos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </SelectField>
          <TextField label="Empieza el" type="date" required value={rot.ancla} onChange={(e) => setRot({ ...rot, ancla: e.target.value })} hint="Ese día le toca el primer día de la secuencia." />
          <TextField label="Hasta (opcional)" type="date" value={rot.hasta} onChange={(e) => setRot({ ...rot, hasta: e.target.value })} />
          <div className={s.acciones}>
            <Button type="submit" variant="primary" loading={enviando}>
              Asignar
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
