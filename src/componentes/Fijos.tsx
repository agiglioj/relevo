'use client';

// Un turno fijo nuevo o abierto: quién, qué turno (entero o una parte), qué día de la semana y cuáles
// del mes, si es ese día o el anterior, con qué prioridad y desde cuándo.

import { useState, type FormEvent } from 'react';
import { DIAS_LARGOS } from '@/lib/fechas';
import { useFocoEnError } from '@/lib/foco';
import { cuandoFijo, franjasDe, type FijoVista } from '@/lib/fijos';
import { Banner } from './Banner';
import { Button } from './Button';
import { Checkbox } from './Controls';
import { SelectField, TextArea, TextField } from './Field';
import s from './Formularios.module.css';

export interface TipoFijo {
  id: string;
  sigla: string;
  nombre: string;
  /** HH:MM */
  inicio: string;
  minutos: number;
}

export type FijoGuardado = Omit<FijoVista, 'id'> & { id?: string };

const SEMANAS = [1, 2, 3, 4, 5, -1];

export function FormFijo({
  inicial,
  modo,
  equipo,
  tipos,
  hoy,
  enviando = false,
  errorServidor,
  onGuardar,
  onQuitar,
}: {
  /** null: uno nuevo. */
  inicial: FijoVista | null;
  /** semana: un día fijo a la semana (todos los martes); mes: días fijos del mes (el 1.º y el 2.º domingo). */
  modo: 'semana' | 'mes';
  equipo: Array<{ id: string; nombre: string }>;
  tipos: TipoFijo[];
  hoy: string;
  enviando?: boolean;
  errorServidor?: string;
  onGuardar: (v: FijoGuardado) => void;
  onQuitar?: () => void;
}) {
  const [persona, setPersona] = useState(inicial?.personaId ?? '');
  const [tipo, setTipo] = useState(inicial?.tipoId ?? '');
  const [parte, setParte] = useState(inicial?.desdeHora ? `${inicial.desdeHora}-${inicial.hastaHora}` : 'entero');
  const [dia, setDia] = useState(String(inicial?.diaSemana ?? 2));
  const todas = modo === 'semana';
  const [semanas, setSemanas] = useState<number[]>(inicial?.semanas ?? []);
  const [antes, setAntes] = useState(String(inicial?.desplazamiento ?? 0));
  const [prioridad, setPrioridad] = useState(String(inicial?.prioridad ?? 1));
  const [desde, setDesde] = useState(inicial?.desde ?? hoy);
  const [hasta, setHasta] = useState(inicial?.hasta ?? '');
  const [nota, setNota] = useState(inicial?.nota ?? '');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const elegido = tipos.find((t) => t.id === tipo);
  const franjas = elegido ? franjasDe(elegido) : [];
  const franja = franjas.find((f) => f.valor === parte) ?? franjas[0];
  const errores = {
    persona: intentado && !persona ? 'Elige a quién.' : undefined,
    tipo: intentado && !tipo ? 'Elige el turno.' : undefined,
    semanas: intentado && !todas && !semanas.length ? 'Marca al menos uno.' : undefined,
    prioridad: intentado && !(Number(prioridad) >= 1 && Number(prioridad) <= 99) ? 'Un número de 1 a 99.' : undefined,
    desde: intentado && !desde ? 'Pon desde cuándo.' : undefined,
    hasta: intentado && hasta && hasta < desde ? 'Tiene que ser después de «Desde».' : undefined,
  };
  const resumen = cuandoFijo({ diaSemana: Number(dia), semanas: todas ? null : semanas, desplazamiento: Number(antes) });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setIntentado(true);
    const fallan =
      !persona || !tipo || (!todas && !semanas.length) || !(Number(prioridad) >= 1 && Number(prioridad) <= 99) || !desde || Boolean(hasta && hasta < desde);
    if (fallan) {
      setFallos((n) => n + 1);
      return;
    }
    onGuardar({
      id: inicial?.id,
      personaId: persona,
      tipoId: tipo,
      diaSemana: Number(dia),
      semanas: todas ? null : [...semanas].sort((a, b) => a - b),
      desplazamiento: Number(antes),
      desdeHora: franja?.desde ?? null,
      hastaHora: franja?.hasta ?? null,
      prioridad: Number(prioridad),
      desde,
      hasta: hasta || null,
      nota: nota.trim(),
    });
  }

  return (
    <form ref={formRef} className={s.form} noValidate onSubmit={enviar} aria-label={inicial ? 'Turno fijo' : 'Turno fijo nuevo'}>
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <SelectField label="Persona" required value={persona} onChange={(e) => setPersona(e.target.value)} error={errores.persona}>
        <option value="">Elige a quién</option>
        {equipo.map((x) => (
          <option key={x.id} value={x.id}>
            {x.nombre}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Turno"
        required
        value={tipo}
        onChange={(e) => {
          setTipo(e.target.value);
          setParte('entero');
        }}
        error={errores.tipo}
      >
        <option value="">Elige el turno</option>
        {tipos.map((t) => (
          <option key={t.id} value={t.id}>
            {t.sigla} · {t.nombre}
          </option>
        ))}
      </SelectField>
      {franjas.length > 1 ? (
        <SelectField label="Qué parte hace" value={parte} onChange={(e) => setParte(e.target.value)} hint="El resto del turno queda sin cubrir para que lo haga otra persona.">
          {franjas.map((f) => (
            <option key={f.valor} value={f.valor}>
              {f.etiqueta}
            </option>
          ))}
        </SelectField>
      ) : null}
      <SelectField label="Día de la semana" value={dia} onChange={(e) => setDia(e.target.value)}>
        {DIAS_LARGOS.map((d, i) => (
          <option key={d} value={i + 1}>
            {d.charAt(0).toLocaleUpperCase('es-ES') + d.slice(1)}
          </option>
        ))}
      </SelectField>
      {!todas ? (
        <fieldset className={s.grupo}>
          <legend className={s.leyenda}>Cuáles del mes</legend>
          <div className={s.semanas}>
            {SEMANAS.map((n) => (
              <Checkbox
                key={n}
                label={n === -1 ? 'El último' : `El ${n}.º`}
                checked={semanas.includes(n)}
                onCheckedChange={(v) => setSemanas((l) => (v ? [...l, n] : l.filter((x) => x !== n)))}
              />
            ))}
          </div>
          {errores.semanas ? (
            <p className={s.error} role="alert">
              {errores.semanas}
            </p>
          ) : null}
        </fieldset>
      ) : null}
      <SelectField label="Qué día lo hace" value={antes} onChange={(e) => setAntes(e.target.value)}>
        <option value="0">Ese mismo día</option>
        <option value="-1">El día antes (por ejemplo, la preguardia)</option>
      </SelectField>
      <p className={s.resumen}>
        {resumen}
        {elegido ? ` · ${elegido.sigla}${franja?.desde ? `, ${franja.etiqueta.charAt(0).toLocaleLowerCase('es-ES')}${franja.etiqueta.slice(1)}` : ''}` : ''}
      </p>
      <TextField
        label="Prioridad"
        type="number"
        inputMode="numeric"
        min={1}
        max={99}
        value={prioridad}
        onChange={(e) => setPrioridad(e.target.value)}
        error={errores.prioridad}
        hint="Si dos fijos caen en el mismo turno y día, se pone antes el de número más bajo. Todos van antes que las secuencias."
      />
      <div className={s.par}>
        <TextField label="Desde" type="date" required value={desde} onChange={(e) => setDesde(e.target.value)} error={errores.desde} />
        <TextField label="Hasta (opcional)" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} error={errores.hasta} />
      </div>
      <TextArea label="Nota (opcional)" rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
      <div className={s.botones}>
        {onQuitar ? (
          <Button variant="danger" onClick={onQuitar} disabled={enviando}>
            Quitar
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={enviando}>
          Guardar
        </Button>
      </div>
    </form>
  );
}
