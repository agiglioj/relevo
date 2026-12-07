'use client';

import { useState, type FormEvent } from 'react';
import { horas } from '@/lib/formato';
import { useFocoEnError } from '@/lib/foco';
import { COMO_AUSENCIA, type TurnoEnFechas } from '@/lib/ausencias';
import type { TipoAusencia } from '@/lib/turnos';
import { Banner } from './Banner';
import { Button } from './Button';
import { SegmentedControl } from './Controls';
import { SelectField, TextArea, TextField } from './Field';
import s from './Formularios.module.css';


export interface OpcionTurno {
  id: string;
  /** «Lun 7 dic · M 08:00–15:00» */
  etiqueta: string;
}

/** Proponer una permuta (S03): el turno que entrego y el que quiero a cambio. */
export function FormPermuta({
  misTurnos,
  susTurnos,
  mostrarErrores = false,
  errorServidor,
  enviando = false,
  mioInicial = '',
  onEnviar,
  onCancelar,
}: {
  /** El turno que ya viene elegido (al pulsar «Proponer una permuta» en uno de mis turnos). */
  mioInicial?: string;
  misTurnos: OpcionTurno[];
  susTurnos: Array<{ persona: string; turnos: OpcionTurno[] }>;
  /** Para la página de piezas: enseña el estado inválido sin tener que pulsar. */
  mostrarErrores?: boolean;
  /** Lo que devuelve el servidor, por ejemplo una solicitud ya pendiente para ese turno. */
  errorServidor?: string;
  enviando?: boolean;
  onEnviar?: (v: { mio: string; suyo: string; mensaje: string }) => void;
  onCancelar?: () => void;
}) {
  const [mio, setMio] = useState(mioInicial);
  const [suyo, setSuyo] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [intentado, setIntentado] = useState(mostrarErrores);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const errMio = intentado && !mio ? 'Elige el turno que entregas.' : undefined;
  const errSuyo = intentado && !suyo ? 'Elige el turno que quieres a cambio.' : undefined;

  function enviar(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    if (mio && suyo) onEnviar?.({ mio, suyo, mensaje: mensaje.trim() });
    else setFallos((n) => n + 1);
  }

  return (
    <form ref={formRef} className={s.form} noValidate onSubmit={enviar} aria-label="Proponer permuta">
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <SelectField label="Tu turno" required value={mio} onChange={(e) => setMio(e.target.value)} error={errMio}>
        <option value="">Elige un turno tuyo</option>
        {misTurnos.map((t) => (
          <option key={t.id} value={t.id}>
            {t.etiqueta}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Lo cambias por"
        required
        value={suyo}
        onChange={(e) => setSuyo(e.target.value)}
        error={errSuyo}
        hint="Solo aparecen turnos que no rompen las reglas de descanso de ninguno de los dos."
      >
        <option value="">Elige el turno de un compañero</option>
        {susTurnos.map((g) => (
          <optgroup key={g.persona} label={g.persona}>
            {g.turnos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.etiqueta}
              </option>
            ))}
          </optgroup>
        ))}
      </SelectField>
      <TextArea label="Mensaje (opcional)" rows={2} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Tengo médico el lunes por la mañana." />
      <div className={s.botones}>
        <Button variant="secondary" onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" loading={enviando}>
          Proponer permuta
        </Button>
      </div>
    </form>
  );
}

const ORDEN_AUSENCIAS: TipoAusencia[] = ['no_disponible', 'curso_congreso', 'vacaciones', 'permiso', 'otro'];

/**
 * Avisar de una ausencia o pedirla (S07). La baja, los cursos y lo demás entran directos; las
 * vacaciones y los permisos los aprueba el jefe. Con personas, lo registra el jefe para otro.
 */
export function FormAusencia({
  hoy,
  turnos = [],
  personas,
  inicioDia = (f) => `${f}T00:00:00`,
  errorServidor,
  enviando = false,
  onEnviar,
}: {
  /** Día por defecto, AAAA-MM-DD. */
  hoy: string;
  /** Los turnos de quien se ausenta, para avisar del cruce con las fechas elegidas. */
  turnos?: TurnoEnFechas[] | ((personaId: string) => TurnoEnFechas[]);
  /** Solo si el jefe la registra para otra persona. */
  personas?: Array<{ id: string; nombre: string }>;
  /** El instante en que empieza un día en la unidad, para comparar con los turnos. */
  inicioDia?: (fecha: string) => string;
  errorServidor?: string;
  enviando?: boolean;
  onEnviar?: (v: { tipo: TipoAusencia; desde: string; hasta: string; detalle: string; personaId: string }) => void;
}) {
  const [personaId, setPersonaId] = useState('');
  const [tipo, setTipo] = useState<TipoAusencia>('no_disponible');
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(hoy);
  const [detalle, setDetalle] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const como = COMO_AUSENCIA[tipo];
  const conDetalle = tipo !== 'no_disponible';
  const faltaDetalle = tipo === 'otro' && detalle.trim().length < 3;
  const faltaPersona = Boolean(personas) && !personaId;
  const errFechas = desde && hasta && hasta < desde ? 'La fecha final no puede ser anterior a la inicial.' : undefined;
  const errDetalle = intentado && faltaDetalle ? 'Escribe qué es.' : undefined;
  const errPersona = intentado && faltaPersona ? 'Elige a quién.' : undefined;
  const lista = typeof turnos === 'function' ? (personaId ? turnos(personaId) : []) : turnos;
  const ini = desde ? Date.parse(inicioDia(desde)) : NaN;
  const fin = hasta ? Date.parse(inicioDia(sumarUnDia(hasta))) : NaN;
  const cruzan = Number.isNaN(ini) || Number.isNaN(fin) ? [] : lista.filter((t) => Date.parse(t.inicioIso) < fin && Date.parse(t.finIso) > ini);
  const uno = cruzan.length === 1;
  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label={personas ? 'Registrar una ausencia' : 'Avisar de una ausencia'}
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (errFechas || faltaDetalle || faltaPersona || !desde || !hasta) {
          setFallos((n) => n + 1);
          return;
        }
        onEnviar?.({ tipo, desde, hasta, detalle: conDetalle ? detalle.trim() : '', personaId });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      {personas ? (
        <SelectField label="Persona" required value={personaId} onChange={(e) => setPersonaId(e.target.value)} error={errPersona}>
          <option value="">Elige a quién</option>
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </SelectField>
      ) : null}
      <SelectField label="Qué es" value={tipo} onChange={(e) => setTipo(e.target.value as TipoAusencia)} hint={como.ayuda}>
        {ORDEN_AUSENCIAS.map((x) => (
          <option key={x} value={x}>
            {COMO_AUSENCIA[x].etiqueta}
          </option>
        ))}
      </SelectField>
      <div className={s.par}>
        <TextField label="Desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} required />
        <TextField label="Hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} required error={errFechas} hint="Días completos, los dos incluidos." />
      </div>
      {conDetalle ? (
        <TextField
          label={tipo === 'otro' ? 'Qué es' : 'Detalle (opcional)'}
          required={tipo === 'otro'}
          maxLength={200}
          value={detalle}
          onChange={(e) => setDetalle(e.target.value)}
          error={errDetalle}
          hint={tipo === 'curso_congreso' ? 'Por ejemplo, el nombre del curso o del congreso. Lo veis solo tú y tu jefe.' : 'Lo veis solo tú y tu jefe.'}
        />
      ) : null}
      {cruzan.length ? (
        <Banner tone="warning" title={uno ? 'Hay un turno en esas fechas' : `Hay ${cruzan.length} turnos en esas fechas`}>
          <ul className={s.turnos}>
            {cruzan.map((x) => (
              <li key={x.inicioIso} className="num">
                {x.etiqueta}
              </li>
            ))}
          </ul>
          {personas ? como.turnos(uno).replace('tu jefe recibe el aviso', 'la persona recibe el aviso').replace('a tu nombre', 'a su nombre') : como.turnos(uno)}
        </Banner>
      ) : null}
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          {personas ? 'Registrar ausencia' : como.directa ? 'Avisar' : `Pedir ${tipo === 'vacaciones' ? 'vacaciones' : 'permiso'}`}
        </Button>
      </div>
    </form>
  );
}

function sumarUnDia(fecha: string): string {
  return new Date(Date.parse(`${fecha}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

/** Corregir las horas de un turno ya hecho (S08): entrada y salida reales, con motivo. */
export function FormHoras({
  inicio,
  fin,
  onEnviar,
}: {
  inicio: string;
  fin: string;
  onEnviar?: (v: { inicio: string; fin: string; motivo: string }) => void;
}) {
  const [entrada, setEntrada] = useState(inicio);
  const [salida, setSalida] = useState(fin);
  const [motivo, setMotivo] = useState('');
  const [aviso, setAviso] = useState<string>();
  const [errMotivo, setErrMotivo] = useState<string>();
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label="Corregir horas"
      onSubmit={(e) => {
        e.preventDefault();
        if (entrada === inicio && salida === fin) {
          setAviso('No has cambiado ninguna hora.');
          return;
        }
        if (motivo.trim().length < 3) {
          setErrMotivo('Explica en pocas palabras por qué cambian las horas.');
          setFallos((n) => n + 1);
          return;
        }
        onEnviar?.({ inicio: entrada, fin: salida, motivo: motivo.trim() });
      }}
    >
      {aviso ? (
        <Banner tone="info" live>
          {aviso}
        </Banner>
      ) : null}
      <div className={s.par}>
        <TextField label="Entrada" type="time" value={entrada} onChange={(e) => {
            setEntrada(e.target.value);
            setAviso(undefined);
          }} />
        <TextField
          label="Salida"
          type="time"
          value={salida}
          onChange={(e) => {
            setSalida(e.target.value);
            setAviso(undefined);
          }}
          hint="Si sales al día siguiente, se cuenta solo."
        />
      </div>
      <TextArea
        label="Motivo"
        rows={2}
        required
        value={motivo}
        onChange={(e) => {
          setMotivo(e.target.value);
          setErrMotivo(undefined);
        }}
        error={errMotivo}
        placeholder="Me quedé a terminar un ingreso."
      />
      <div className={s.botones}>
        <Button type="submit" variant="primary">
          Enviar corrección
        </Button>
      </div>
    </form>
  );
}

/** «4», «1,5», «2.5» o «2:30» a minutos; vacío o mal escrito, null. */
export function minutosDeTexto(texto: string): number | null {
  const v = texto.trim().replace(/\s*h$/i, '');
  const dec = /^(\d{1,3})(?:[,.](\d{1,2}))?$/.exec(v);
  if (dec) return Math.round((Number(dec[1]) + (dec[2] ? Number(`0.${dec[2]}`) : 0)) * 60);
  const hm = /^(\d{1,3}):([0-5]\d)$/.exec(v);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  return null;
}

/**
 * El jefe apunta horas en el saldo de una persona (S16, S20): horas que no salen de un turno, como
 * una guardia que se paga con horas de más o las que se dan por otras funciones, con su concepto.
 * Restar sirve para corregir un apunte: el libro de horas no se borra. Pagar como extra saca del
 * saldo las horas que se pagan en la nómina.
 */
export function FormApunteHoras({
  personas = [],
  persona: fija,
  hoy,
  errorServidor,
  enviando = false,
  inicial = 'sumar',
  onApuntar,
}: {
  personas?: Array<{ id: string; nombre: string }>;
  /** Abierto desde la ficha de alguien: ya se sabe a quién. */
  persona?: { id: string; nombre: string };
  /** Día por defecto, AAAA-MM-DD. */
  hoy: string;
  /** Lo que devuelve el servidor, por ejemplo un mes ya cerrado. */
  errorServidor?: string;
  enviando?: boolean;
  inicial?: 'sumar' | 'restar' | 'pagar';
  onApuntar?: (v: { personaId: string; fecha: string; minutos: number; concepto: string; tipo: 'ajuste' | 'pago_extra' }) => void;
}) {
  const [personaId, setPersonaId] = useState(fija?.id ?? '');
  const [fecha, setFecha] = useState(hoy);
  const [cantidad, setCantidad] = useState('');
  const [sentido, setSentido] = useState<'sumar' | 'restar' | 'pagar'>(inicial);
  const [concepto, setConcepto] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);

  const minutos = minutosDeTexto(cantidad);
  const nombre = fija?.nombre ?? personas.find((p) => p.id === personaId)?.nombre;
  const errPersona = intentado && !personaId ? 'Elige a quién apuntas las horas.' : undefined;
  const errFecha = intentado && !fecha ? 'Elige el día.' : undefined;
  const errHoras = intentado && !minutos ? 'Escribe las horas: por ejemplo, 4, 1,5 o 2:30.' : undefined;
  const errConcepto = intentado && concepto.trim().length < 3 ? 'Escribe el concepto: lo verá la persona en su saldo.' : undefined;

  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label="Apuntar horas"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        setIntentado(true);
        if (!personaId || !fecha || !minutos || concepto.trim().length < 3) {
          setFallos((n) => n + 1);
          return;
        }
        onApuntar?.({
          personaId,
          fecha,
          minutos: sentido === 'sumar' ? minutos : -minutos,
          concepto: concepto.trim(),
          tipo: sentido === 'pagar' ? 'pago_extra' : 'ajuste',
        });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      {fija ? null : (
        <SelectField label="Persona" required value={personaId} onChange={(e) => setPersonaId(e.target.value)} error={errPersona}>
          <option value="">Elige a quién</option>
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </SelectField>
      )}
      <SegmentedControl
        label="Qué apuntas"
        items={[
          { value: 'sumar', label: 'Sumar' },
          { value: 'restar', label: 'Restar' },
          { value: 'pagar', label: 'Pagar como extra' },
        ]}
        value={sentido}
        onValueChange={(v) => setSentido(v as 'sumar' | 'restar' | 'pagar')}
      />
      <div className={s.par}>
        <TextField
          label="Horas"
          required
          inputMode="decimal"
          autoComplete="off"
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          error={errHoras}
          hint="Por ejemplo, 4, 1,5 o 2:30."
        />
        <TextField label="Día" type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} error={errFecha} hint="Decide el mes en que cuenta." />
      </div>
      <TextArea
        label="Concepto"
        rows={2}
        required
        maxLength={500}
        value={concepto}
        onChange={(e) => setConcepto(e.target.value)}
        error={errConcepto}
        placeholder={sentido === 'pagar' ? 'Pagadas en la nómina de enero.' : 'Guardia con traslado: se pagan 4 h más.'}
      />
      <p className={s.resumen} aria-live="polite">
        {minutos && nombre
          ? sentido === 'pagar'
            ? `Paga ${horas(minutos)} como extra: salen del saldo de ${nombre}.`
            : `${sentido === 'sumar' ? 'Suma' : 'Resta'} ${horas(minutos)} ${sentido === 'sumar' ? 'al' : 'del'} saldo de ${nombre}.`
          : sentido === 'restar'
            ? 'Restar sirve para corregir un apunte: el libro de horas no se borra.'
            : sentido === 'pagar'
              ? 'Las horas pagadas en la nómina salen del saldo.'
              : ''}
      </p>
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          {sentido === 'pagar' ? 'Pagar como extra' : 'Apuntar horas'}
        </Button>
      </div>
    </form>
  );
}

export type PeriodoJornada = 'ejercicio' | 'mes' | 'semana';

/** «1.600», «1600», «140» o «37,5» horas a minutos (el punto separa los miles); vacío o mal escrito, null. */
export function minutosJornada(texto: string): number | null {
  const v = texto.trim().replace(/\s*h$/i, '').replace(/\.(?=\d{3}(\D|$))/g, '');
  const m = /^(\d{1,4})(?:[,.](\d{1,2}))?$/.exec(v);
  if (!m) return null;
  return Math.round((Number(m[1]) + (m[2] ? Number(`0.${m[2]}`) : 0)) * 60);
}

/** La jornada de contrato de una persona (S16): horas al año, al mes o a la semana. Es la referencia del saldo, no un tope. */
export function FormJornada({
  minutos: inicialMin,
  periodo: inicialPer,
  errorServidor,
  enviando = false,
  onGuardar,
}: {
  minutos: number;
  periodo: PeriodoJornada;
  errorServidor?: string;
  enviando?: boolean;
  onGuardar?: (v: { minutos: number; periodo: PeriodoJornada }) => void;
}) {
  const [cantidad, setCantidad] = useState(inicialMin ? String(Math.round((inicialMin / 60) * 100) / 100).replace('.', ',') : '');
  const [periodo, setPeriodo] = useState<PeriodoJornada>(inicialPer);
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const minutos = minutosJornada(cantidad);
  const errHoras = intentado && minutos == null ? 'Escribe las horas: por ejemplo, 1.600, 140 o 35.' : undefined;
  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label="Jornada de contrato"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (minutos == null) {
          setFallos((n) => n + 1);
          return;
        }
        onGuardar?.({ minutos, periodo });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <SegmentedControl
        label="Cada cuánto"
        items={[
          { value: 'ejercicio', label: 'Al año' },
          { value: 'mes', label: 'Al mes' },
          { value: 'semana', label: 'A la semana' },
        ]}
        value={periodo}
        onValueChange={(v) => setPeriodo(v as PeriodoJornada)}
      />
      <TextField
        label="Horas de contrato"
        required
        inputMode="decimal"
        autoComplete="off"
        value={cantidad}
        onChange={(e) => setCantidad(e.target.value)}
        error={errHoras}
        hint="Es la referencia para el saldo, no un tope. Se reparte por los días del contrato."
      />
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          Guardar jornada
        </Button>
      </div>
    </form>
  );
}

export interface ActividadExterna {
  lugar: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** HH:MM */
  desde: string;
  /** HH:MM; si no pasa de la de inicio, es del día siguiente. */
  hasta: string;
  nota: string;
}

/** Una actividad de la agenda personal (S01): un turno en otro sitio, una clase, lo que sea. Solo la ve su dueño. */
export function FormActividad({
  inicial,
  errorServidor,
  enviando = false,
  onGuardar,
  onBorrar,
}: {
  inicial: ActividadExterna;
  errorServidor?: string;
  enviando?: boolean;
  onGuardar?: (v: ActividadExterna) => void;
  /** Solo al editar una que ya existe. */
  onBorrar?: () => void;
}) {
  const [v, setV] = useState(inicial);
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const errLugar = intentado && !v.lugar.trim() ? 'Escribe dónde o qué es.' : undefined;
  const errFecha = intentado && !v.fecha ? 'Elige el día.' : undefined;
  const errHoras = intentado && (!v.desde || !v.hasta) ? 'Pon la hora de inicio y la de fin.' : undefined;
  const diaSiguiente = v.desde && v.hasta && v.hasta <= v.desde;
  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label="Actividad de la agenda personal"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (!v.lugar.trim() || !v.fecha || !v.desde || !v.hasta) {
          setFallos((n) => n + 1);
          return;
        }
        onGuardar?.({ ...v, lugar: v.lugar.trim(), nota: v.nota.trim() });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <TextField
        label="Dónde o qué"
        required
        maxLength={120}
        value={v.lugar}
        onChange={(e) => setV({ ...v, lugar: e.target.value })}
        error={errLugar}
        placeholder="Guardia en otro hospital"
        hint="Solo lo ves tú: ni tu jefe ni tus compañeros."
      />
      <TextField label="Día" type="date" required value={v.fecha} onChange={(e) => setV({ ...v, fecha: e.target.value })} error={errFecha} />
      <div className={s.par}>
        <TextField label="Desde" type="time" required value={v.desde} onChange={(e) => setV({ ...v, desde: e.target.value })} error={errHoras} />
        <TextField
          label="Hasta"
          type="time"
          required
          value={v.hasta}
          onChange={(e) => setV({ ...v, hasta: e.target.value })}
          hint={diaSiguiente ? 'Termina al día siguiente.' : undefined}
        />
      </div>
      <TextArea label="Nota (opcional)" rows={2} maxLength={500} value={v.nota} onChange={(e) => setV({ ...v, nota: e.target.value })} />
      <div className={s.botones}>
        {onBorrar ? (
          <Button variant="danger" onClick={onBorrar} disabled={enviando}>
            Borrar
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={enviando}>
          Guardar
        </Button>
      </div>
    </form>
  );
}
