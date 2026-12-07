'use client';

// Secuencias de guardia (S19): plantillas que se tocan para añadir, las secuencias rotativas, las
// especiales (diagonales sin fin de semana, un día fijo a la semana, días fijos del mes), quién sigue
// cada secuencia y la generación del cuadrante en borrador: primero lo fijo, después lo que rota.

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, CalendarCheck, CalendarCog, CalendarDays, ChevronRight, Plus, Repeat, Trash2 } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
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
  /** Si se hace el fin de semana; si no, lo que cae en sábado o domingo queda vacante. */
  finDeSemana: boolean;
}

export interface RotacionVista {
  id: string;
  personaId: string;
  cicloId: string;
  ancla: string;
  desde: string;
  hasta: string | null;
}

interface Omitido {
  fecha: string;
  persona: string;
  sigla: string;
  motivo: string;
}

type InicialCiclo = { nombre: string; pasos: Array<string | null>; finDeSemana: boolean };

type Plantilla =
  | { clave: string; tipo: 'ciclo'; titulo: string; texto: string; icono: ReactNode; inicial: InicialCiclo }
  | { clave: string; tipo: 'fijo'; titulo: string; texto: string; icono: ReactNode; modo: 'semana' | 'mes' };

function mensaje(texto: string): string {
  if (/rotaciones_sin_solape/.test(texto)) return 'Esa persona ya sigue otra secuencia en esas fechas: termina la otra antes.';
  if (/duplicate key|unique/i.test(texto)) return 'Ya hay una secuencia con ese nombre.';
  if (/row-level security/i.test(texto)) return 'No tienes permiso para cambiar esto.';
  return texto;
}

export function EditorSecuencias(p: {
  tipos: TipoPaso[];
  /** Los tipos con su horario, para los turnos fijos y las plantillas. */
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
  const [ciclo, setCiclo] = useState<CicloVista | null>(null);
  const [inicialCiclo, setInicialCiclo] = useState<InicialCiclo>({ nombre: '', pasos: [], finDeSemana: true });
  const [tituloCiclo, setTituloCiclo] = useState('Nueva secuencia');
  const [fijo, setFijo] = useState<FijoVista | null>(null);
  const [modoFijo, setModoFijo] = useState<'semana' | 'mes'>('semana');
  const [omitidos, setOmitidos] = useState<Omitido[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [rot, setRot] = useState({ persona: '', ciclo: '', ancla: p.hoy, hasta: '' });
  const [gen, setGen] = useState({ desde: p.hoy, hasta: p.hastaPorDefecto });
  const [generado, setGenerado] = useState<string>('');
  const nombre = (id: string) => p.equipo.find((x) => x.id === id)?.nombre ?? 'Alguien';
  const nombreCiclo = (id: string) => p.ciclos.find((x) => x.id === id)?.nombre ?? 'una secuencia';
  const tipoDe = (id: string) => p.tiposFijo.find((t) => t.id === id);
  const g24 = p.tiposFijo.find((t) => t.minutos === 1440)?.id ?? p.tipos[0]?.id ?? null;
  const d12 = p.tiposFijo.find((t) => t.minutos === 720)?.id ?? p.tipos[0]?.id ?? null;
  const libres = (n: number) => Array.from({ length: n }, () => null);

  const plantillas: Plantilla[] = [
    ...(p.configura
      ? ([
          {
            clave: 'g3',
            tipo: 'ciclo',
            titulo: 'Guardia cada 3 días',
            texto: 'Rotativa: la guardia y dos días libres.',
            icono: <Repeat aria-hidden="true" />,
            inicial: { nombre: 'Guardia cada 3 días', pasos: [g24, ...libres(2)], finDeSemana: true },
          },
          {
            clave: 'g6',
            tipo: 'ciclo',
            titulo: 'Guardia cada 6 días',
            texto: 'Rotativa: cada semana cae un día antes, en diagonal hacia atrás.',
            icono: <Repeat aria-hidden="true" />,
            inicial: { nombre: 'Guardia cada 6 días', pasos: [g24, ...libres(5)], finDeSemana: true },
          },
          {
            clave: 'd12',
            tipo: 'ciclo',
            titulo: 'Diagonal de 12 h sin fines de semana',
            texto: 'Especial: el D12 cada 6 días; lo que cae en sábado o domingo queda vacante.',
            icono: <ArrowDownLeft aria-hidden="true" />,
            inicial: { nombre: 'Diagonal del D12', pasos: [d12, ...libres(5)], finDeSemana: false },
          },
        ] satisfies Plantilla[])
      : []),
    {
      clave: 'semana',
      tipo: 'fijo',
      titulo: 'Un día fijo a la semana',
      texto: 'Especial: por ejemplo, todos los martes la tarde y la noche.',
      icono: <CalendarDays aria-hidden="true" />,
      modo: 'semana',
    },
    {
      clave: 'mes',
      tipo: 'fijo',
      titulo: 'Días fijos del mes',
      texto: 'Especial: el 1.º y el 2.º domingo, o el último sábado de cada mes.',
      icono: <CalendarCheck aria-hidden="true" />,
      modo: 'mes',
    },
    ...(p.configura
      ? ([
          {
            clave: 'blanco',
            tipo: 'ciclo',
            titulo: 'Secuencia en blanco',
            texto: 'Rotativa: eliges tú los días, uno a uno.',
            icono: <Plus aria-hidden="true" />,
            inicial: { nombre: '', pasos: [], finDeSemana: true },
          },
        ] satisfies Plantilla[])
      : []),
  ];

  function limpiar() {
    setError('');
    setHecho('');
    setGenerado('');
    setOmitidos([]);
  }

  function abrirCiclo(c: CicloVista | null, inicial?: InicialCiclo, titulo?: string) {
    limpiar();
    setCiclo(c);
    setInicialCiclo(c ? { nombre: c.nombre, pasos: c.pasos, finDeSemana: c.finDeSemana } : (inicial ?? { nombre: '', pasos: [], finDeSemana: true }));
    setTituloCiclo(c ? 'Cambiar la secuencia' : (titulo ?? 'Nueva secuencia'));
    setAbierto('ciclo');
  }

  function abrirFijo(f: FijoVista | null, modo: 'semana' | 'mes') {
    limpiar();
    setFijo(f);
    setModoFijo(modo);
    setAbierto('fijo');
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
    setHecho(`Secuencia especial de ${nombre(v.personaId)} guardada. Entra en el cuadrante al generar los borradores, antes que las rotativas.`);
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
    setHecho(`Secuencia especial de ${nombre(f.personaId)} quitada. Lo que ya estaba en el cuadrante sigue ahí.`);
    router.refresh();
  }

  const textoFijo = (f: FijoVista) => {
    const t = tipoDe(f.tipoId);
    const parte = parteFijo(f, t);
    return `${cuandoFijo(f)} · ${t?.sigla ?? 'Turno'}${parte ? `, ${parte}` : ''}`;
  };

  async function guardarCiclo(v: { nombre: string; pasos: Array<string | null>; finDeSemana: boolean }) {
    setEnviando(true);
    setError('');
    let id = ciclo?.id;
    if (!id) {
      const { data, error: err } = await sb
        .from('ciclos')
        .insert({ entidad_id: p.entidad, nodo_id: p.nodo, estamento_id: p.estamento, nombre: v.nombre, fin_de_semana: v.finDeSemana })
        .select('id')
        .single();
      if (err || !data) {
        setEnviando(false);
        setError(mensaje(err?.message ?? 'No se pudo crear.'));
        return;
      }
      id = data.id as string;
    } else {
      const { error: e1 } = await sb.from('ciclos').update({ nombre: v.nombre, fin_de_semana: v.finDeSemana }).eq('id', id);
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
    setHecho(`Secuencia «${v.nombre}» guardada. Asígnala a quien la sigue.`);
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
    limpiar();
    const { error: err } = await sb.from('rotaciones').delete().eq('id', id);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    router.refresh();
  }

  async function generar() {
    setEnviando(true);
    limpiar();
    const { data, error: err } = await sb.rpc('generar_cuadrante', { p_nodo: p.nodo, p_estamento: p.estamento, p_desde: gen.desde, p_hasta: gen.hasta });
    setEnviando(false);
    if (err) {
      setError(mensaje(err.message));
      return;
    }
    const r = (data ?? {}) as { fijos?: { creados?: number; omitidos?: Omitido[] }; secuencias?: number; sin_cubrir?: number };
    const deFijos = Number(r.fijos?.creados ?? 0);
    const deSecuencias = Number(r.secuencias ?? 0);
    const huecos = Number(r.sin_cubrir ?? 0);
    const n = deFijos + deSecuencias;
    const turnos = (k: number) => (k === 1 ? '1 turno' : `${k} turnos`);
    const sinCubrir = huecos ? ` Quedan ${huecos === 1 ? '1 sin cubrir' : `${huecos} sin cubrir`}, que se asignan con un clic en el cuadrante.` : '';
    setGenerado(
      n === 0
        ? `No quedaba ningún hueco que rellenar con los fijos ni con las secuencias en esas fechas.${sinCubrir}`
        : `Se pusieron ${turnos(n)} en borrador: ${turnos(deFijos)} de los días fijos y ${turnos(deSecuencias)} de las que rotan.${sinCubrir} Revísalos en el cuadrante y publícalos cuando estén bien.`,
    );
    setOmitidos(r.fijos?.omitidos ?? []);
    router.refresh();
  }

  const quienSigue = (c: CicloVista) => {
    const r = p.rotaciones.filter((x) => x.cicloId === c.id);
    return r.length ? `La sigue${r.length > 1 ? 'n' : ''} ${r.map((x) => nombre(x.personaId)).join(', ')}.` : 'Nadie la sigue todavía.';
  };

  const tarjetaCiclo = (c: CicloVista) => (
    <li key={c.id} className={s.tarjeta}>
      <div className={s.navMes}>
        <strong>{c.nombre}</strong>
        {p.configura ? (
          <Button size="sm" variant="ghost" onClick={() => abrirCiclo(c)}>
            Cambiar
          </Button>
        ) : null}
      </div>
      <PasosSecuencia pasos={c.pasos} tipos={p.tipos} />
      <p className={s.suave}>
        Se repite cada {c.pasos.length === 1 ? 'día' : `${c.pasos.length} días`}
        {c.finDeSemana ? '' : '; lo que cae en sábado o domingo queda vacante'}. {quienSigue(c)}
      </p>
    </li>
  );

  const tarjetaFijo = (f: FijoVista) => (
    <li key={f.id}>
      <button
        type="button"
        className={`${s.tarjeta} ${s.tarjetaBoton}`}
        onClick={() => abrirFijo(f, f.semanas ? 'mes' : 'semana')}
        aria-label={`Abrir la secuencia especial de ${nombre(f.personaId)}: ${textoFijo(f)}`}
      >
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
  );

  const rotativas = p.ciclos.filter((c) => c.finDeSemana);
  const diagonales = p.ciclos.filter((c) => !c.finDeSemana);
  const porSemana = p.fijos.filter((f) => !f.semanas);
  const porMes = p.fijos.filter((f) => f.semanas);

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

      <section className={s.seccion} aria-labelledby="pla">
        <h2 id="pla" className={s.tituloSeccion}>
          Añadir
        </h2>
        <ul className={s.plantillas} aria-label="Plantillas">
          {plantillas.map((pl) => (
            <li key={pl.clave}>
              <button
                type="button"
                className={s.plantilla}
                onClick={() => (pl.tipo === 'ciclo' ? abrirCiclo(null, pl.inicial, pl.titulo) : abrirFijo(null, pl.modo))}
              >
                <span className={s.plantillaIcono}>{pl.icono}</span>
                <span className={s.plantillaTexto}>
                  <strong>{pl.titulo}</strong>
                  <span className={s.suave}>{pl.texto}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {!p.configura ? <p className={s.suave}>Las secuencias que rotan las crea quien configura la unidad.</p> : null}
      </section>

      <section className={s.seccion} aria-labelledby="rotat">
        <h2 id="rotat" className={s.tituloSeccion}>
          Secuencias rotativas
        </h2>
        {rotativas.length ? <ul className={s.lista}>{rotativas.map(tarjetaCiclo)}</ul> : <p className={s.suave}>Ninguna todavía: añade una desde las plantillas.</p>}
      </section>

      <section className={s.seccion} aria-labelledby="espec">
        <h2 id="espec" className={s.tituloSeccion}>
          Secuencias especiales
        </h2>
        <p className={s.suave}>Lo de un día fijo va antes que lo que rota: si los dos caen en la misma guardia, se la queda el día fijo.</p>
        <h3 className={s.subtitulo}>Diagonales sin fines de semana</h3>
        {diagonales.length ? <ul className={s.lista}>{diagonales.map(tarjetaCiclo)}</ul> : <p className={s.suave}>Ninguna.</p>}
        <h3 className={s.subtitulo}>Un día fijo a la semana</h3>
        {porSemana.length ? <ul className={s.lista}>{porSemana.map(tarjetaFijo)}</ul> : <p className={s.suave}>Ninguno.</p>}
        <h3 className={s.subtitulo}>Días fijos del mes</h3>
        {porMes.length ? <ul className={s.lista}>{porMes.map(tarjetaFijo)}</ul> : <p className={s.suave}>Ninguno.</p>}
      </section>

      <section className={s.seccion} aria-labelledby="rot">
        <div className={s.navMes}>
          <h2 id="rot" className={s.tituloSeccion}>
            Quién sigue cada secuencia
          </h2>
          {p.ciclos.length ? (
            <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" />} onClick={() => (limpiar(), setAbierto('rotacion'))}>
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
          <p className={s.suave}>Nadie sigue todavía una secuencia rotativa ni una diagonal.</p>
        )}
      </section>

      <section className={s.seccion} aria-labelledby="gen">
        <h2 id="gen" className={s.tituloSeccion}>
          Generar el cuadrante
        </h2>
        <p className={s.suave}>
          Pone en borrador, día a día, primero los días fijos (por prioridad) y después lo que rota, solo donde falta gente para la cobertura y nunca encima de otro
          turno de la misma persona ni en sus ausencias aprobadas.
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
              {omitidos.length === 1 ? 'Un día fijo no se puso' : `${omitidos.length} días fijos no se pusieron`}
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

      <Dialog open={abierto === 'ciclo'} onOpenChange={(v) => !v && setAbierto('')} title={tituloCiclo} kind="sheet">
        <FormSecuencia
          key={ciclo?.id ?? `nueva-${tituloCiclo}`}
          tipos={p.tipos}
          inicial={inicialCiclo}
          enviando={enviando}
          errorServidor={error || undefined}
          onGuardar={guardarCiclo}
        />
      </Dialog>

      <Dialog
        open={abierto === 'fijo'}
        onOpenChange={(v) => !v && setAbierto('')}
        title={modoFijo === 'semana' ? 'Un día fijo a la semana' : 'Días fijos del mes'}
        kind="sheet"
      >
        <FormFijo
          key={fijo?.id ?? `nuevo-${modoFijo}`}
          inicial={fijo}
          modo={modoFijo}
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
