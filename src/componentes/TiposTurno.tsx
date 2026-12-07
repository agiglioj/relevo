'use client';

import { useId, useState, type FormEvent } from 'react';
import { Clock } from 'lucide-react';
import { COLORES_TURNO, NOMBRE_COLOR, type ColorTurno } from '@/lib/turnos';
import { useFocoEnError } from '@/lib/foco';
import { horas } from '@/lib/formato';
import { Button } from './Button';
import { Switch } from './Controls';
import { EtiquetaTurno } from './EtiquetaTurno';
import { TextField } from './Field';
import s from './TiposTurno.module.css';

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function minutosDe(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Cuánto dura un turno según su hora de entrada y de salida, en hora de reloj local.
 * Si sale a la misma hora o antes, sale al día siguiente: de 08:00 a 08:00 son 24 h,
 * y de 20:00 a 08:00, 12 h. Sin las dos horas, no hay cálculo.
 */
export function duracionTurno(entrada: string, salida: string): { minutos: number; diaSiguiente: boolean } | null {
  if (!HORA.test(entrada) || !HORA.test(salida)) return null;
  const a = minutosDe(entrada);
  const b = minutosDe(salida);
  const diaSiguiente = b <= a;
  return { minutos: diaSiguiente ? b + 1440 - a : b - a, diaSiguiente };
}

export interface TipoTurnoNuevo {
  nombre: string;
  sigla: string;
  color: ColorTurno;
  /** Hora local de entrada, «08:00». */
  inicio: string;
  /** Duración calculada a partir de la entrada y la salida. */
  minutos: number;
  cuentaEnJornada: boolean;
}

/**
 * Alta de un tipo de turno (S17, S12). Los horarios cambian de un sitio a otro, así que nunca
 * se suponen: se pregunta a qué hora entra y a qué hora sale, y la app calcula cuánto dura.
 * De aquí salen las horas de cada turno, de los ciclos que lo usan y de las reglas.
 */
export function FormTipoTurno({ unidad, onGuardar }: { unidad: string; onGuardar?: (t: TipoTurnoNuevo) => void }) {
  const id = useId();
  const [nombre, setNombre] = useState('');
  const [sigla, setSigla] = useState('');
  const [color, setColor] = useState<ColorTurno>('gris');
  const [entrada, setEntrada] = useState('');
  const [salida, setSalida] = useState('');
  const [enJornada, setEnJornada] = useState(true);
  const [errores, setErrores] = useState<Partial<Record<'nombre' | 'sigla' | 'entrada' | 'salida', string>>>({});
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const duracion = duracionTurno(entrada, salida);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const nuevos: typeof errores = {};
    if (!nombre.trim()) nuevos.nombre = 'Escribe el nombre del turno.';
    if (!sigla.trim()) nuevos.sigla = 'Pon una sigla de hasta 6 caracteres.';
    if (!HORA.test(entrada)) nuevos.entrada = 'Pon a qué hora entra.';
    if (!HORA.test(salida)) nuevos.salida = 'Pon a qué hora sale.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length || !duracion) {
      setFallos((n) => n + 1);
      return;
    }
    onGuardar?.({ nombre: nombre.trim(), sigla: sigla.trim(), color, inicio: entrada, minutos: duracion.minutos, cuentaEnJornada: enJornada });
  };

  return (
    <form ref={formRef} className={s.form} aria-labelledby={id} noValidate onSubmit={enviar}>
      <div className={s.cabecera}>
        <h3 id={id} className={s.titulo}>
          Nuevo tipo de turno
        </h3>
        <p className={s.subtitulo}>{unidad}. A qué hora entra y a qué hora sale: la duración la calcula la app.</p>
      </div>

      <div className={s.par}>
        <TextField
          label="Nombre"
          required
          value={nombre}
          onChange={(e) => {
            setNombre(e.target.value);
            if (errores.nombre) setErrores((x) => ({ ...x, nombre: undefined }));
          }}
          error={errores.nombre}
          placeholder="Guardia 24 h"
        />
        <TextField
          label="Sigla"
          required
          maxLength={6}
          value={sigla}
          onChange={(e) => {
            setSigla(e.target.value.toLocaleUpperCase('es-ES'));
            if (errores.sigla) setErrores((x) => ({ ...x, sigla: undefined }));
          }}
          error={errores.sigla}
          hint="Lo que se ve en el cuadrante."
          placeholder="G24"
        />
      </div>

      <div className={s.par}>
        <TextField
          label="Entra a las"
          type="time"
          required
          value={entrada}
          onChange={(e) => {
            setEntrada(e.target.value);
            if (errores.entrada) setErrores((x) => ({ ...x, entrada: undefined }));
          }}
          error={errores.entrada}
        />
        <TextField
          label="Sale a las"
          type="time"
          required
          value={salida}
          onChange={(e) => {
            setSalida(e.target.value);
            if (errores.salida) setErrores((x) => ({ ...x, salida: undefined }));
          }}
          error={errores.salida}
          hint="Si sale al día siguiente, pon igual su hora: de 08:00 a 08:00 son 24 h."
        />
      </div>

      <p className={s.duracion} aria-live="polite">
        <Clock aria-hidden="true" />
        {duracion ? (
          <span>
            Dura <strong className="num">{horas(duracion.minutos)}</strong>
            {duracion.diaSiguiente ? `. Sale al día siguiente a las ${salida}.` : '.'}
          </span>
        ) : (
          <span>Con la entrada y la salida, aquí sale cuánto dura.</span>
        )}
      </p>

      <fieldset className={s.colores}>
        <legend className={s.leyenda}>Color</legend>
        <div className={s.opciones}>
          {COLORES_TURNO.map((c) => (
            <label key={c} className={s.opcion}>
              <input type="radio" name={`${id}-color`} value={c} checked={color === c} onChange={() => setColor(c)} />
              <span className={s.muestra} style={{ background: `var(--turno-${c}-bg)`, color: `var(--turno-${c}-texto)` }} aria-hidden="true">
                {sigla.trim() || 'Aa'}
              </span>
              <span>{NOMBRE_COLOR[c]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <Switch
        label="Cuenta en la jornada"
        description="Apágalo si este turno se paga aparte, como algunas guardias."
        checked={enJornada}
        onCheckedChange={setEnJornada}
      />

      <div className={s.pie}>
        <span className={s.vista}>
          <span className={s.vistaTexto}>Así se verá:</span>
          <EtiquetaTurno sigla={sigla.trim() || '?'} color={color} nombre={nombre.trim() || 'turno sin nombre'} />
        </span>
        <Button type="submit" variant="primary">
          Guardar tipo de turno
        </Button>
      </div>
    </form>
  );
}
