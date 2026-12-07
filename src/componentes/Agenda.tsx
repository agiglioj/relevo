'use client';

// La agenda personal (S01): lo que la persona apunta fuera de la unidad, con su tipo propio, de una
// hora a varios días, y los tipos que se crea («Guardia Can Misses» con sigla, color y horario).
// Solo la ve su dueño.

import { useEffect, useId, useRef, useState } from 'react';
import {
  duracionTexto,
  finDe,
  leerImporte,
  MONEDAS,
  resumenEvento,
  textoImporte,
  type TipoExterno,
} from '@/lib/agenda';
import { instante, sumarDias } from '@/lib/fechas';
import { useFocoEnError } from '@/lib/foco';
import { COLORES_TURNO, NOMBRE_COLOR, type ColorTurno } from '@/lib/turnos';
import { Banner } from './Banner';
import { Button } from './Button';
import { SegmentedControl, Switch } from './Controls';
import { EtiquetaTurno } from './EtiquetaTurno';
import { SelectField, TextArea, TextField } from './Field';
import s from './Formularios.module.css';
import c from './TiposTurno.module.css';

export interface ActividadInicial {
  /** '' si no tiene tipo. */
  tipoId: string;
  lugar: string;
  /** AAAA-MM-DD y HH:MM de inicio y de fin. */
  fecha: string;
  hora: string;
  fechaFin: string;
  horaFin: string;
  nota: string;
  /** Texto del campo: «450» o «450,50». */
  importe: string;
  moneda: string;
}

export interface ActividadGuardada {
  tipoId: string | null;
  lugar: string;
  inicio: { fecha: string; hora: string };
  fin: { fecha: string; hora: string };
  nota: string;
  importe: number | null;
  moneda: string | null;
  /** Si cuenta como trabajo para los avisos de descanso. */
  trabajo: boolean;
}

type Modo = 'hora' | 'dias' | 'horas';

const MODOS: Array<{ value: Modo; label: string }> = [
  { value: 'hora', label: 'Día y hora de fin' },
  { value: 'dias', label: 'Días' },
  { value: 'horas', label: 'Horas' },
];

/**
 * Algo de la agenda personal: un turno en otro sitio, un congreso, un viaje. Con un tipo propio se
 * rellenan el lugar, el horario y el importe. Termina a una hora, tras unos días o tras unas horas.
 * Si choca con los turnos de la unidad, el aviso sale arriba y deja guardar igual.
 */
export function FormActividad({
  inicial,
  tipos,
  zona,
  avisos,
  errorServidor,
  enviando = false,
  onCambio,
  onGuardar,
  onBorrar,
}: {
  inicial: ActividadInicial;
  tipos: TipoExterno[];
  zona: string;
  /** Avisos de lo que choca: si hay, el botón guarda igualmente. */
  avisos?: string[];
  errorServidor?: string;
  enviando?: boolean;
  /** Cada vez que cambia algo: los avisos que hubiera ya no valen. */
  onCambio?: () => void;
  onGuardar?: (v: ActividadGuardada) => void;
  /** Solo al editar algo que ya existe. */
  onBorrar?: () => void;
}) {
  const [v, setV] = useState(inicial);
  const [modo, setModo] = useState<Modo>('hora');
  const [dias, setDias] = useState('2');
  const [horasTxt, setHorasTxt] = useState('24');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const avisosRef = useRef<HTMLDivElement>(null);
  const tipo = tipos.find((t) => t.id === v.tipoId);

  // Los avisos salen arriba de la hoja: se lleva la vista hasta ellos.
  useEffect(() => {
    if (avisos?.length) avisosRef.current?.scrollIntoView({ block: 'start' });
  }, [avisos]);

  function cambiar(n: Partial<ActividadInicial>) {
    setV((x) => ({ ...x, ...n }));
    onCambio?.();
  }

  const nDias = /^\d{1,2}$/.test(dias.trim()) ? Number(dias.trim()) : NaN;
  const nHoras = /^\d{1,3}([,.]\d{1,2})?$/.test(horasTxt.trim()) ? Number(horasTxt.trim().replace(',', '.')) : NaN;
  const fin =
    !v.fecha || !v.hora
      ? null
      : modo === 'hora'
        ? v.fechaFin && v.horaFin
          ? { fecha: v.fechaFin, hora: v.horaFin }
          : null
        : modo === 'dias'
          ? nDias >= 1 && nDias <= 31
            ? { fecha: sumarDias(v.fecha, nDias), hora: v.hora }
            : null
          : nHoras > 0 && nHoras <= 744
            ? finDe(v.fecha, v.hora, Math.round(nHoras * 60), zona)
            : null;
  const minutos = fin && v.fecha && v.hora ? Math.round((Date.parse(instante(fin.fecha, fin.hora, zona)) - Date.parse(instante(v.fecha, v.hora, zona))) / 60000) : 0;
  const importe = v.importe.trim() ? leerImporte(v.importe, v.moneda) : null;

  const errLugar = intentado && !v.lugar.trim() ? 'Escribe dónde o qué es.' : undefined;
  const errInicio = intentado && (!v.fecha || !v.hora) ? 'Pon el día y la hora en que empieza.' : undefined;
  const errFin =
    intentado && !errInicio && (!fin || minutos <= 0)
      ? modo === 'hora'
        ? 'El final tiene que ser después del inicio.'
        : modo === 'dias'
          ? 'Escribe de 1 a 31 días.'
          : 'Escribe las horas: por ejemplo, 24 o 7,5.'
      : undefined;
  const errImporte = intentado && v.importe.trim() && importe == null ? 'Escribe solo la cifra: por ejemplo, 450 o 450,50.' : undefined;

  /** Al mover el inicio con el final a una hora, el final se mueve con él y la duración se queda. */
  function moverInicio(fecha: string, hora: string) {
    if (modo === 'hora' && fin && minutos > 0 && fecha && hora) {
      const f = finDe(fecha, hora, minutos, zona);
      cambiar({ fecha, hora, fechaFin: f.fecha, horaFin: f.hora });
    } else cambiar({ fecha, hora });
  }

  function elegirTipo(id: string) {
    const t = tipos.find((x) => x.id === id);
    if (!t) return cambiar({ tipoId: '' });
    const previo = tipos.find((x) => x.id === v.tipoId);
    const f = finDe(v.fecha, t.inicio, t.minutos, zona);
    setModo('hora');
    cambiar({
      tipoId: t.id,
      lugar: !v.lugar.trim() || v.lugar === previo?.lugar ? t.lugar || v.lugar : v.lugar,
      hora: t.inicio,
      fechaFin: f.fecha,
      horaFin: f.hora,
      importe: t.importe != null ? textoImporte(t.importe, t.moneda) : v.importe,
      moneda: t.moneda ?? v.moneda,
    });
  }

  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label="Algo de tu agenda personal"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (!v.lugar.trim() || !v.fecha || !v.hora || !fin || minutos <= 0 || (v.importe.trim() && importe == null)) {
          setFallos((n) => n + 1);
          return;
        }
        onGuardar?.({
          tipoId: v.tipoId || null,
          lugar: v.lugar.trim(),
          inicio: { fecha: v.fecha, hora: v.hora },
          fin,
          nota: v.nota.trim(),
          importe,
          moneda: importe != null ? v.moneda : null,
          trabajo: tipo ? tipo.trabajo : true,
        });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      {avisos?.length ? (
        <div ref={avisosRef}>
          <Banner tone="warning" title="Revisa esto antes de guardar" live>
            <ul className={s.avisos}>
              {avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
            <p>Si es lo previsto, puedes guardarlo igualmente.</p>
          </Banner>
        </div>
      ) : null}
      {tipos.length ? (
        <SelectField label="Tipo" value={v.tipoId} onChange={(e) => elegirTipo(e.target.value)} hint={tipo ? undefined : 'Sin tipo, sale como «Fuera» en gris.'}>
          <option value="">Sin tipo</option>
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.sigla} · {t.nombre}
            </option>
          ))}
        </SelectField>
      ) : null}
      <TextField
        label="Dónde o qué"
        required
        maxLength={120}
        value={v.lugar}
        onChange={(e) => cambiar({ lugar: e.target.value })}
        error={errLugar}
        placeholder="Guardia en otro hospital"
        hint="Solo lo ves tú: ni tu jefe ni tus compañeros."
      />
      <div className={s.par}>
        <TextField label="Empieza el día" type="date" required value={v.fecha} onChange={(e) => moverInicio(e.target.value, v.hora)} error={errInicio} />
        <TextField label="A las" type="time" required value={v.hora} onChange={(e) => moverInicio(v.fecha, e.target.value)} />
      </div>
      <SegmentedControl label="Cuándo termina" items={MODOS} value={modo} onValueChange={(m) => (setModo(m as Modo), onCambio?.())} />
      {modo === 'hora' ? (
        <div className={s.par}>
          <TextField label="Termina el día" type="date" required value={v.fechaFin} onChange={(e) => cambiar({ fechaFin: e.target.value })} error={errFin} />
          <TextField label="A las" type="time" required value={v.horaFin} onChange={(e) => cambiar({ horaFin: e.target.value })} />
        </div>
      ) : modo === 'dias' ? (
        <TextField
          label="Cuántos días dura"
          inputMode="numeric"
          autoComplete="off"
          value={dias}
          onChange={(e) => (setDias(e.target.value), onCambio?.())}
          error={errFin}
          hint="Termina ese número de días después, a la misma hora."
        />
      ) : (
        <TextField
          label="Cuántas horas dura"
          inputMode="decimal"
          autoComplete="off"
          value={horasTxt}
          onChange={(e) => (setHorasTxt(e.target.value), onCambio?.())}
          error={errFin}
        />
      )}
      <p className={s.resumen} aria-live="polite">
        {fin && minutos > 0 ? resumenEvento({ fecha: v.fecha, hora: v.hora }, fin, minutos) : ''}
      </p>
      <div className={s.par}>
        <TextField
          label="Importe (opcional)"
          inputMode="decimal"
          autoComplete="off"
          value={v.importe}
          onChange={(e) => cambiar({ importe: e.target.value })}
          error={errImporte}
        />
        <SelectField label="Moneda" value={v.moneda} onChange={(e) => cambiar({ moneda: e.target.value })}>
          {Object.entries(MONEDAS).map(([k, m]) => (
            <option key={k} value={k}>
              {m.nombre}
            </option>
          ))}
        </SelectField>
      </div>
      <TextArea label="Nota (opcional)" rows={2} maxLength={500} value={v.nota} onChange={(e) => cambiar({ nota: e.target.value })} />
      <div className={s.botones}>
        {onBorrar ? (
          <Button variant="danger" onClick={onBorrar} disabled={enviando}>
            Borrar
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={enviando}>
          {avisos?.length ? 'Guardar igualmente' : 'Guardar'}
        </Button>
      </div>
    </form>
  );
}

export interface TipoExternoEditado {
  nombre: string;
  sigla: string;
  color: ColorTurno;
  lugar: string;
  inicio: string;
  minutos: number;
  trabajo: boolean;
  importe: number | null;
  moneda: string | null;
}

/** Un tipo propio de la agenda: «Guardia Can Misses», «G24 CM», violeta, a las 09:00, 24 h, en Ibiza. */
export function FormTipoExterno({
  inicial,
  enviando = false,
  errorServidor,
  onGuardar,
  onBorrar,
}: {
  inicial?: TipoExterno;
  enviando?: boolean;
  errorServidor?: string;
  onGuardar?: (t: TipoExternoEditado) => void;
  onBorrar?: () => void;
}) {
  const id = useId();
  const porDias = inicial ? inicial.minutos >= 2880 && inicial.minutos % 1440 === 0 : false;
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [sigla, setSigla] = useState(inicial?.sigla ?? '');
  const [color, setColor] = useState<ColorTurno>(inicial?.color ?? 'violeta');
  const [lugar, setLugar] = useState(inicial?.lugar ?? '');
  const [inicio, setInicio] = useState(inicial?.inicio ?? '09:00');
  const [unidad, setUnidad] = useState<'horas' | 'dias'>(porDias ? 'dias' : 'horas');
  const [cuanto, setCuanto] = useState(
    inicial ? (porDias ? String(inicial.minutos / 1440) : String(inicial.minutos / 60).replace('.', ',')) : '24',
  );
  const [trabajo, setTrabajo] = useState(inicial?.trabajo ?? true);
  const [importe, setImporte] = useState(inicial ? textoImporte(inicial.importe, inicial.moneda) : '');
  const [moneda, setMoneda] = useState(inicial?.moneda ?? 'EUR');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);

  const n = Number(cuanto.trim().replace(',', '.'));
  const minutos = /^\d{1,3}([,.]\d{1,2})?$/.test(cuanto.trim()) ? Math.round(n * (unidad === 'dias' ? 1440 : 60)) : NaN;
  const importeN = importe.trim() ? leerImporte(importe, moneda) : null;
  const errNombre = intentado && !nombre.trim() ? 'Ponle un nombre: por ejemplo, Guardia Can Misses.' : undefined;
  const errSigla = intentado && !sigla.trim() ? 'Pon una sigla corta: es lo que se ve en el calendario.' : undefined;
  const errDura = intentado && !(minutos >= 15 && minutos <= 44640) ? 'Entre un cuarto de hora y 31 días.' : undefined;
  const errImporte = intentado && importe.trim() && importeN == null ? 'Escribe solo la cifra: por ejemplo, 450 o 450,50.' : undefined;

  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label={inicial ? `Tipo ${inicial.nombre}` : 'Nuevo tipo de tu agenda'}
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (!nombre.trim() || !sigla.trim() || !(minutos >= 15 && minutos <= 44640) || !inicio || (importe.trim() && importeN == null)) {
          setFallos((x) => x + 1);
          return;
        }
        onGuardar?.({
          nombre: nombre.trim(),
          sigla: sigla.trim(),
          color,
          lugar: lugar.trim(),
          inicio,
          minutos,
          trabajo,
          importe: importeN,
          moneda: importeN != null ? moneda : null,
        });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <TextField label="Nombre" required maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} error={errNombre} placeholder="Guardia Can Misses" />
      <TextField
        label="Sigla"
        required
        maxLength={6}
        value={sigla}
        onChange={(e) => setSigla(e.target.value)}
        error={errSigla}
        placeholder="G24 CM"
        hint="Lo que se ve en el calendario, hasta 6 letras."
      />
      <fieldset className={c.colores}>
        <legend className={c.leyenda}>Color</legend>
        <div className={c.opciones}>
          {COLORES_TURNO.map((k) => (
            <label key={k} className={c.opcion}>
              <input type="radio" name={`${id}-color`} value={k} checked={color === k} onChange={() => setColor(k)} />
              <span className={c.muestra} style={{ background: `var(--turno-${k}-bg)`, color: `var(--turno-${k}-texto)` }} aria-hidden="true">
                {sigla.trim() || 'Aa'}
              </span>
              <span>{NOMBRE_COLOR[k]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <TextField label="Dónde (opcional)" maxLength={120} value={lugar} onChange={(e) => setLugar(e.target.value)} placeholder="Hospital Can Misses, Ibiza" />
      <div className={s.par}>
        <TextField label="Empieza a las" type="time" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
        <TextField label="Dura" inputMode="decimal" autoComplete="off" required value={cuanto} onChange={(e) => setCuanto(e.target.value)} error={errDura} />
      </div>
      <SegmentedControl
        label="En"
        items={[
          { value: 'horas', label: 'Horas' },
          { value: 'dias', label: 'Días' },
        ]}
        value={unidad}
        onValueChange={(u) => setUnidad(u as 'horas' | 'dias')}
      />
      <p className={s.resumen} aria-live="polite">
        {minutos >= 15 && minutos <= 44640 ? `Dura ${duracionTexto(minutos)} desde las ${inicio}.` : ''}
      </p>
      <Switch
        label="Cuenta como trabajo"
        description="Al apuntarlo, avisa si choca con tu descanso o con las horas seguidas de tus turnos de la unidad."
        checked={trabajo}
        onCheckedChange={setTrabajo}
      />
      <div className={s.par}>
        <TextField label="Importe (opcional)" inputMode="decimal" autoComplete="off" value={importe} onChange={(e) => setImporte(e.target.value)} error={errImporte} />
        <SelectField label="Moneda" value={moneda} onChange={(e) => setMoneda(e.target.value)}>
          {Object.entries(MONEDAS).map(([k, m]) => (
            <option key={k} value={k}>
              {m.nombre}
            </option>
          ))}
        </SelectField>
      </div>
      <div className={c.pie}>
        <span className={c.vista}>
          <span className={c.vistaTexto}>Así se verá:</span>
          <EtiquetaTurno sigla={sigla.trim() || '?'} color={color} nombre={nombre.trim() || 'tipo sin nombre'} />
        </span>
        <span className={s.botones}>
          {onBorrar ? (
            <Button variant="danger" onClick={onBorrar} disabled={enviando}>
              Borrar
            </Button>
          ) : null}
          <Button type="submit" variant="primary" loading={enviando}>
            Guardar el tipo
          </Button>
        </span>
      </div>
    </form>
  );
}
