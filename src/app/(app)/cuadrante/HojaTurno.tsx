'use client';

// Un turno abierto por quien gestiona (S14), desde el calendario o desde la lista del día: quién lo
// hace y, sin pasar por una solicitud, darlo a otra persona, permutarlo, añadir a una segunda
// persona, repartirlo por tramos, cambiarlo de día, liberarlo o quitarlo del cuadrante. En lo
// publicado se revisan las reglas y se avisa a quien cambia; una regla relativa o una persona de más
// piden motivo.

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight, CalendarArrowUp, Hand, Scissors, Trash2, UserPlus, UserRound } from 'lucide-react';
import { Badge } from '@/componentes/Badge';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { ActionItem, ActionList, Dialog } from '@/componentes/Dialog';
import { EtiquetaTurno } from '@/componentes/EtiquetaTurno';
import { SelectField, TextArea, TextField } from '@/componentes/Field';
import { corteMitad, EditorTramos, tramosDe } from '@/componentes/Tramos';
import { fechaCorta, fechaLarga, fechaLargaMayuscula, instante } from '@/lib/fechas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import type { ColorTurno } from '@/lib/turnos';
import s from '../app.module.css';

export interface TramoCambio {
  id: string;
  personaId: string | null;
  inicioIso: string;
  finIso: string;
  inicio: string;
  fin: string;
  diaSiguiente: boolean;
  estado: 'borrador' | 'publicado' | 'realizado' | 'fraccionado' | 'anulado';
}

export interface TurnoCambio {
  /** El turno entero (el original si va por tramos). */
  puesto: string;
  /** Id del tipo de turno, para añadir a otra persona en el mismo. */
  tipo: string;
  fecha: string;
  sigla: string;
  color: ColorTurno;
  nombre: string;
  partido: boolean;
  tramos: TramoCambio[];
}

type Vista = 'menu' | 'tramo' | 'reasignar' | 'permutar' | 'anadir' | 'tramos' | 'mover' | 'liberar' | 'quitar';

/** Cortes frecuentes de una guardia de 24 h: la tarde y la noche, o solo la noche (12 h más el pase). */
const CORTES = [
  { etiqueta: 'Tarde y noche, desde las 15:00', hora: '15:00' },
  { etiqueta: 'Noche, desde las 21:00', hora: '21:00' },
];

const vivo = (e: TramoCambio['estado']) => e === 'borrador' || e === 'publicado';

export function HojaTurno({
  turno,
  turnos,
  personas,
  zona,
  nodo,
  estamento,
  ahora,
  onCerrar,
  onHecho,
}: {
  /** El turno abierto; null, cerrado. */
  turno: TurnoCambio | null;
  /** Los turnos del mes, para permutar. */
  turnos: TurnoCambio[];
  personas: Array<{ id: string; nombre: string }>;
  zona: string;
  nodo: string;
  estamento: string;
  /** La hora de la página (ms): un turno que ya terminó no se libera. */
  ahora: number;
  onCerrar: () => void;
  onHecho: (mensaje: string) => void;
}) {
  return (
    <Dialog
      open={turno != null}
      onOpenChange={(v) => !v && onCerrar()}
      title={turno ? turno.nombre : 'Turno'}
      description={turno ? fechaLargaMayuscula(turno.fecha) : undefined}
      kind="sheet"
    >
      {turno ? <Contenido key={turno.puesto} turno={turno} turnos={turnos} personas={personas} zona={zona} nodo={nodo} estamento={estamento} ahora={ahora} onHecho={onHecho} /> : null}
    </Dialog>
  );
}

function Contenido({
  turno,
  turnos,
  personas,
  zona,
  nodo,
  estamento,
  ahora,
  onHecho,
}: {
  turno: TurnoCambio;
  turnos: TurnoCambio[];
  personas: Array<{ id: string; nombre: string }>;
  zona: string;
  nodo: string;
  estamento: string;
  ahora: number;
  onHecho: (mensaje: string) => void;
}) {
  const entero = !turno.partido && turno.tramos.length === 1;
  const [vista, setVista] = useState<Vista>('menu');
  const [tramo, setTramo] = useState<TramoCambio | null>(entero ? turno.tramos[0] : null);
  const [destino, setDestino] = useState('');
  const [otro, setOtro] = useState('');
  const [dia, setDia] = useState(turno.fecha);
  const [cortes, setCortes] = useState<string[]>(entero ? [corteMitad(turno.tramos[0].inicioIso, turno.tramos[0].finIso)] : []);
  const [quien, setQuien] = useState<Array<string | null | ''>>(entero ? [turno.tramos[0].personaId ?? '', ''] : []);
  const [regla, setRegla] = useState('');
  /** RG002: una regla relativa; RG003: una persona de más. */
  const [codigo, setCodigo] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const sb = clienteNavegador();
  const nombre = (id: string | null) => (id ? (personas.find((p) => p.id === id)?.nombre ?? 'Alguien') : 'Sin cubrir');
  const horario = (tr: TramoCambio) => `${tr.inicio}–${tr.fin}${tr.diaSiguiente ? ' (+1)' : ''}`;
  const hecho = turno.tramos.some((x) => x.estado === 'realizado');
  const publicado = turno.tramos.some((x) => x.estado === 'publicado');
  const avisados = [...new Set(turno.tramos.filter((x) => x.estado === 'publicado' && x.personaId).map((x) => nombre(x.personaId)))];

  function ir(v: Vista) {
    setVista(v);
    setError('');
    setRegla('');
    setCodigo('');
    setMotivo('');
  }

  async function ejecutar(llamada: (forzar: boolean, motivo: string | undefined) => PromiseLike<{ error: { message: string; code?: string } | null }>, listo: string) {
    setEnviando(true);
    setError('');
    const forzar = Boolean(regla);
    const { error: err } = await llamada(forzar, forzar ? motivo.trim() : undefined);
    setEnviando(false);
    if (err) {
      if ((err.code === 'RG002' || err.code === 'RG003') && !forzar) {
        setRegla(err.message);
        setCodigo(err.code);
        return;
      }
      setError(err.message);
      return;
    }
    onHecho(listo);
  }

  const otrosTurnos = turnos.flatMap((t) =>
    t.tramos
      .filter((x) => x.id !== tramo?.id && x.personaId && x.personaId !== tramo?.personaId && vivo(x.estado))
      .map((x) => ({ id: x.id, etiqueta: `${fechaCorta(t.fecha)} · ${t.sigla} ${horario(x)} · ${nombre(x.personaId)}` })),
  );
  const tramosNuevos = tramo ? tramosDe(tramo.inicioIso, tramo.finIso, cortes, quien) : [];
  const cortesRapidos = tramo
    ? CORTES.map((c) => ({ ...c, iso: instante(turno.fecha, c.hora, zona) })).filter(
        (c) => Date.parse(c.iso) > Date.parse(tramo.inicioIso) && Date.parse(c.iso) < Date.parse(tramo.finIso),
      )
    : [];
  const pideMotivo = regla ? (
    <>
      <Banner tone="warning" title={codigo === 'RG003' ? 'Con ella el turno pasa de lo previsto' : 'Se incumple una regla relativa'} live>
        {regla.replace(/^Se incumple una regla: /, '')}
      </Banner>
      <TextArea
        label="Motivo para hacerlo igualmente"
        rows={2}
        required
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        hint={codigo === 'RG003' ? 'Lo verá el equipo en el cuadrante.' : 'Queda registrado junto al incumplimiento.'}
      />
    </>
  ) : null;
  const sinMotivo = Boolean(regla) && motivo.trim().length < 3;
  const atras = (
    <Button variant="secondary" onClick={() => ir(entero || vista === 'tramo' ? 'menu' : 'tramo')}>
      Atrás
    </Button>
  );

  return (
    <div className={s.seccion}>
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}

      {vista === 'menu' ? (
        <>
          <ul className={s.lista} aria-label="Quién lo hace">
            {turno.tramos.map((tr) => (
              <li key={tr.id} className={s.acciones}>
                <EtiquetaTurno sigla={turno.sigla} color={turno.color} nombre={turno.nombre} size="sm" />
                <span className="num">{horario(tr)}</span>
                <strong>{nombre(tr.personaId)}</strong>
                {tr.estado === 'borrador' ? <Badge tone="neutral">Borrador</Badge> : tr.estado === 'realizado' ? <Badge tone="success">Hecho</Badge> : null}
                {!entero && vivo(tr.estado) ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setTramo(tr);
                      setQuien([tr.personaId ?? '', '']);
                      ir('tramo');
                    }}
                    aria-label={`Cambiar el tramo de ${horario(tr)}, ${nombre(tr.personaId)}`}
                  >
                    Cambiar
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {hecho ? (
            <p className={s.suave}>
              {entero
                ? 'Ya está hecho y sus horas cuentan. Si hubo un error, se corrige con un apunte en su ficha de Equipo y horas.'
                : 'Parte de este turno ya está hecha: los tramos que quedan se cambian uno a uno.'}
            </p>
          ) : (
            <ActionList label="Qué hacer con el turno">
              {entero && tramo ? (
                <>
                  <ActionItem
                    icon={<UserRound aria-hidden="true" />}
                    label={tramo.personaId ? 'Darlo a otra persona' : 'Ponerle a alguien'}
                    hint={tramo.personaId ? 'O dejarlo sin cubrir.' : 'Elige quién lo hace.'}
                    onSelect={() => ir('reasignar')}
                  />
                  {tramo.personaId ? (
                    <ActionItem icon={<ArrowLeftRight aria-hidden="true" />} label="Permutarlo con otro turno" hint="Cada persona se queda con el turno de la otra." onSelect={() => ir('permutar')} />
                  ) : null}
                  <ActionItem
                    icon={<Scissors aria-hidden="true" />}
                    label="Repartirlo por tramos"
                    hint="Por ejemplo, la mañana para una persona y la tarde y la noche para otra."
                    onSelect={() => ir('tramos')}
                  />
                  <ActionItem icon={<CalendarArrowUp aria-hidden="true" />} label="Cambiarlo de día" hint="Mismo horario y misma persona, otro día." onSelect={() => ir('mover')} />
                  {tramo.estado === 'publicado' && tramo.personaId && Date.parse(tramo.finIso) > ahora ? (
                    <ActionItem icon={<Hand aria-hidden="true" />} label="Liberarlo para que alguien se apunte" hint="Queda sin nadie y le llega el aviso al equipo." onSelect={() => ir('liberar')} />
                  ) : null}
                </>
              ) : null}
              {turno.tramos.every((x) => x.personaId) ? (
                <ActionItem
                  icon={<UserPlus aria-hidden="true" />}
                  label="Añadir otra persona"
                  hint="Otro igual ese día: la guardia doble o quien acompaña a alguien que no la hace sin nadie."
                  onSelect={() => ir('anadir')}
                />
              ) : null}
              <ActionItem
                icon={<Trash2 aria-hidden="true" />}
                label="Quitarlo del cuadrante"
                hint={publicado ? 'Se anula y quien lo tenía recibe el aviso.' : 'Es un borrador: sale del cuadrante sin avisar a nadie.'}
                tone="danger"
                onSelect={() => ir('quitar')}
              />
            </ActionList>
          )}
          {!entero ? <p className={s.suave}>Va repartido por tramos: cada tramo se cambia por separado. Para cambiarlo de día, quítalo y ponlo en el día nuevo.</p> : null}
        </>
      ) : null}

      {vista === 'tramo' && tramo ? (
        <>
          <p className={s.texto}>
            {turno.sigla} · {horario(tramo)} · {nombre(tramo.personaId)}
          </p>
          <ActionList label="Qué hacer con el tramo">
            <ActionItem
              icon={<UserRound aria-hidden="true" />}
              label={tramo.personaId ? 'Darlo a otra persona' : 'Ponerle a alguien'}
              hint={tramo.personaId ? 'O dejarlo sin cubrir.' : 'Elige quién lo hace.'}
              onSelect={() => ir('reasignar')}
            />
            {tramo.personaId ? (
              <ActionItem icon={<ArrowLeftRight aria-hidden="true" />} label="Permutarlo con otro turno" hint="Cada persona se queda con el turno de la otra." onSelect={() => ir('permutar')} />
            ) : null}
            {tramo.estado === 'publicado' && tramo.personaId && Date.parse(tramo.finIso) > ahora ? (
              <ActionItem icon={<Hand aria-hidden="true" />} label="Liberarlo para que alguien se apunte" hint="Queda sin nadie y le llega el aviso al equipo." onSelect={() => ir('liberar')} />
            ) : null}
          </ActionList>
          <div className={s.acciones}>
            <Button variant="secondary" onClick={() => ir('menu')}>
              Atrás
            </Button>
          </div>
        </>
      ) : null}

      {vista === 'reasignar' && tramo ? (
        <form
          className={s.seccion}
          onSubmit={(e) => {
            e.preventDefault();
            if (!destino || sinMotivo) return;
            const persona = destino === '__sin__' ? null : destino;
            void ejecutar(
              (forzar, m) => // Sin persona, el turno queda sin nadie: la base acepta null aunque los tipos generados digan string.
              sb.rpc('reasignar_turno', { p_turno: tramo.id, p_persona: persona as string, p_forzar: forzar, p_motivo: m }),
              persona ? `${turno.sigla} del ${fechaLarga(turno.fecha)}: pasa a ${nombre(persona)}.` : `${turno.sigla} del ${fechaLarga(turno.fecha)}: queda sin cubrir.`,
            );
          }}
        >
          <SelectField label="Para quién" required value={destino} onChange={(e) => setDestino(e.target.value)}>
            <option value="">Elige a quién</option>
            {personas
              .filter((p) => p.id !== tramo.personaId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            {tramo.personaId ? <option value="__sin__">Dejarlo sin cubrir</option> : null}
          </SelectField>
          {pideMotivo}
          <div className={s.acciones}>
            {atras}
            <Button type="submit" variant="primary" loading={enviando} disabled={!destino || sinMotivo}>
              {regla ? 'Hacerlo igualmente' : 'Guardar'}
            </Button>
          </div>
        </form>
      ) : null}

      {vista === 'permutar' && tramo ? (
        <form
          className={s.seccion}
          onSubmit={(e) => {
            e.preventDefault();
            if (!otro || sinMotivo) return;
            void ejecutar((forzar, m) => sb.rpc('permutar_turnos', { p_a: tramo.id, p_b: otro, p_forzar: forzar, p_motivo: m }), 'Permuta hecha. Las dos personas reciben el aviso.');
          }}
        >
          <SelectField label="Por cuál" required value={otro} onChange={(e) => setOtro(e.target.value)} hint="Turnos del mes de otras personas.">
            <option value="">Elige el otro turno</option>
            {otrosTurnos.map((x) => (
              <option key={x.id} value={x.id}>
                {x.etiqueta}
              </option>
            ))}
          </SelectField>
          {pideMotivo}
          <div className={s.acciones}>
            {atras}
            <Button type="submit" variant="primary" loading={enviando} disabled={!otro || sinMotivo}>
              {regla ? 'Hacerlo igualmente' : 'Permutar'}
            </Button>
          </div>
        </form>
      ) : null}

      {vista === 'anadir' ? (
        <form
          className={s.seccion}
          onSubmit={(e) => {
            e.preventDefault();
            if (!destino || sinMotivo) return;
            void ejecutar(
              (forzar, m) =>
                sb.rpc('asignar_turno', {
                  p_nodo: nodo,
                  p_estamento: estamento,
                  p_tipo_turno: turno.tipo,
                  p_fecha: turno.fecha,
                  p_persona: destino,
                  p_forzar: forzar,
                  p_motivo: m,
                }),
              `${turno.sigla} del ${fechaLarga(turno.fecha)}: ${nombre(destino)} entra como segunda persona, en borrador hasta que publiques.`,
            );
          }}
        >
          <p className={s.suave}>Otro {turno.sigla} ese día para una persona más. Entra en borrador: el equipo lo ve cuando publiques.</p>
          <SelectField label="Quién" required value={destino} onChange={(e) => setDestino(e.target.value)}>
            <option value="">Elige a quién</option>
            {personas
              .filter((p) => !turno.tramos.some((x) => x.personaId === p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
          </SelectField>
          {pideMotivo}
          <div className={s.acciones}>
            <Button variant="secondary" onClick={() => ir('menu')}>
              Atrás
            </Button>
            <Button type="submit" variant="primary" loading={enviando} disabled={!destino || sinMotivo}>
              {regla ? 'Añadirla igualmente' : 'Añadir'}
            </Button>
          </div>
        </form>
      ) : null}

      {vista === 'tramos' && tramo ? (
        <form
          className={s.seccion}
          onSubmit={(e) => {
            e.preventDefault();
            if (tramosNuevos.some((x) => x.personaId === '') || sinMotivo) return;
            void ejecutar(
              (forzar, m) =>
                sb.rpc('fraccionar_turno', {
                  p_turno: tramo.id,
                  p_tramos: tramosNuevos.map((x) => ({ inicio: x.inicio, fin: x.fin, persona_id: x.personaId || null })),
                  p_forzar: forzar,
                  p_motivo: m,
                }),
              'Turno repartido por tramos. Cada persona recibe el aviso.',
            );
          }}
        >
          {cortesRapidos.length ? (
            <div className={s.acciones} role="group" aria-label="Cortes frecuentes">
              {cortesRapidos.map((c) => (
                <Button
                  key={c.hora}
                  size="sm"
                  variant={cortes.length === 1 && Date.parse(cortes[0]) === Date.parse(c.iso) ? 'primary' : 'secondary'}
                  onClick={() => {
                    setCortes([c.iso]);
                    setQuien([quien[0] ?? '', quien.length > 1 ? (quien[quien.length - 1] ?? '') : '']);
                  }}
                >
                  {c.etiqueta}
                </Button>
              ))}
            </div>
          ) : null}
          <EditorTramos
            inicioIso={tramo.inicioIso}
            finIso={tramo.finIso}
            zona={zona}
            fechaTurno={turno.fecha}
            cortes={cortes}
            personas={quien}
            opciones={personas}
            sinCubrir
            onCambio={(c, p) => {
              setCortes(c);
              setQuien(p);
            }}
          />
          {pideMotivo}
          <div className={s.acciones}>
            {atras}
            <Button type="submit" variant="primary" loading={enviando} disabled={tramosNuevos.some((x) => x.personaId === '') || sinMotivo}>
              {regla ? 'Hacerlo igualmente' : 'Repartir'}
            </Button>
          </div>
        </form>
      ) : null}

      {vista === 'mover' && tramo ? (
        <form
          className={s.seccion}
          onSubmit={(e) => {
            e.preventDefault();
            if (!dia || dia === turno.fecha || sinMotivo) return;
            void ejecutar(
              (forzar, m) => sb.rpc('mover_turno', { p_turno: tramo.id, p_fecha: dia, p_forzar: forzar, p_motivo: m }),
              `${turno.sigla} de ${nombre(tramo.personaId)}: pasa al ${fechaLarga(dia)}.`,
            );
          }}
        >
          <TextField
            label="Día nuevo"
            type="date"
            required
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            hint={`Mismo horario (${horario(tramo)}) y misma persona.${tramo.estado === 'publicado' && tramo.personaId ? ` ${nombre(tramo.personaId)} recibe el aviso.` : ''}`}
          />
          {pideMotivo}
          <div className={s.acciones}>
            {atras}
            <Button type="submit" variant="primary" loading={enviando} disabled={!dia || dia === turno.fecha || sinMotivo}>
              {regla ? 'Hacerlo igualmente' : 'Cambiar de día'}
            </Button>
          </div>
        </form>
      ) : null}

      {vista === 'liberar' && tramo ? (
        <div className={s.seccion}>
          <p className={s.texto}>
            {tramo.personaId ? `${nombre(tramo.personaId)} deja de tenerlo. ` : ''}Al equipo le llega el aviso de que está libre; en Turnos libres ves quién se apunta y a qué hora, y eliges.
          </p>
          <div className={s.acciones}>
            {atras}
            <Button variant="primary" loading={enviando} onClick={() => void ejecutar(() => sb.rpc('liberar_turno', { p_turno: tramo.id, p_criterio: 'reparto' }), 'Turno liberado. El equipo ya tiene el aviso.')}>
              Liberar
            </Button>
          </div>
          <Link className={s.botonEnlace} href="/ofertas">
            Ver turnos libres
          </Link>
        </div>
      ) : null}

      {vista === 'quitar' ? (
        <div className={s.seccion}>
          <p className={s.texto}>
            {turno.nombre} del {fechaLarga(turno.fecha)} sale del cuadrante.{' '}
            {avisados.length ? `${avisados.join(' y ')} ${avisados.length > 1 ? 'reciben' : 'recibe'} el aviso.` : 'Nadie recibe aviso: no estaba publicado.'}
          </p>
          <div className={s.acciones}>
            <Button variant="secondary" onClick={() => ir('menu')}>
              Atrás
            </Button>
            <Button variant="danger" loading={enviando} onClick={() => void ejecutar(() => sb.rpc('quitar_turno', { p_turno: turno.puesto }), `${turno.sigla} del ${fechaLarga(turno.fecha)}: sale del cuadrante.`)}>
              Quitar
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
