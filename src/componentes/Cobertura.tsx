'use client';

import { useId, useState, type FormEvent } from 'react';
import { CircleAlert } from 'lucide-react';
import type { ColorTurno } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import { Banner } from './Banner';
import { Button } from './Button';
import { Contador, Switch } from './Controls';
import { EtiquetaTurno } from './EtiquetaTurno';
import { SelectField, TextField } from './Field';
import s from './Cobertura.module.css';

export type ClaseDia = 'laborable' | 'fin_de_semana' | 'festivo';

export interface TipoCobertura {
  id: string;
  sigla: string;
  color: ColorTurno;
  nombre: string;
  /** Hora local de entrada, «08:00». */
  inicio: string;
  minutos: number;
}

/** Personas por tipo de turno en cada clase de día. */
export type ValoresCobertura = Record<ClaseDia, Record<string, number>>;

/**
 * Turno que puede ir con una persona más y turno cuyo lugar ocupa esa persona, por clase de día.
 * En Miramar, la guardia de 24 h que va con dos cubre entre semana el turno de 12 h y el fin de
 * semana el de 6 h.
 */
export type ReemplazosCobertura = Partial<Record<ClaseDia, { tipo: string; reemplaza: string } | null>>;

export const CLASES_DIA: Array<{ clase: ClaseDia; titulo: string; cuando: string }> = [
  { clase: 'laborable', titulo: 'Lunes a viernes', cuando: 'de lunes a viernes' },
  { clase: 'fin_de_semana', titulo: 'Sábados y domingos', cuando: 'los sábados y domingos' },
  { clase: 'festivo', titulo: 'Festivos', cuando: 'los festivos' },
];

/** Cuándo se cuenta cuánta gente hay a la vez: a las 10:00, a las 17:00 y a las 03:00. */
const MOMENTOS = [
  { nombre: 'mañana', minuto: 10 * 60 },
  { nombre: 'tarde', minuto: 17 * 60 },
  { nombre: 'noche', minuto: 27 * 60 },
] as const;

function minutosDe(hora: string): number {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
}

/** «08:00» y 720 minutos dan «20:00». */
export function horaDeSalida(t: Pick<TipoCobertura, 'inicio' | 'minutos'>): string {
  const fin = (minutosDe(t.inicio) + t.minutos) % 1440;
  return `${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`;
}

export interface ALaVez {
  momento: (typeof MOMENTOS)[number]['nombre'];
  personas: number;
}

/**
 * Cuántas personas hay a la vez de mañana, de tarde y de noche con unos turnos y sus personas.
 * Con una mañana de 6 h, un día de 12 h y una guardia de 24 h, una de cada: 3, 2 y 1.
 */
export function personasALaVez(tipos: TipoCobertura[], personas: Record<string, number>): ALaVez[] {
  return MOMENTOS.map((m) => ({
    momento: m.nombre,
    personas: tipos.reduce((n, t) => {
      const ini = minutosDe(t.inicio);
      const fin = ini + t.minutos;
      const cubre = (ini <= m.minuto && m.minuto < fin) || (ini <= m.minuto - 1440 && m.minuto - 1440 < fin);
      return n + (cubre ? (personas[t.id] ?? 0) : 0);
    }, 0),
  }));
}

function mayuscula(t: string): string {
  return t.charAt(0).toLocaleUpperCase('es-ES') + t.slice(1);
}

/** «Día 12 h» da «turno de día 12 h», como en los avisos del servidor. */
function turnoDe(nombre: string): string {
  return `turno de ${nombre.charAt(0).toLocaleLowerCase('es-ES')}${nombre.slice(1)}`;
}

function ResumenALaVez({ datos }: { datos: ALaVez[] }) {
  return (
    <p className={s.aLaVez}>
      <span className={s.aLaVezTitulo}>A la vez:</span>{' '}
      {datos.map((d, i) => (
        <span key={d.momento} className={cx(s.momento, d.personas === 0 && s.nadie)}>
          {d.personas === 0 ? <CircleAlert aria-hidden="true" /> : null}
          {d.personas === 0 ? `nadie de ${d.momento}` : `${d.personas} de ${d.momento}`}
          {i < datos.length - 1 ? <span aria-hidden="true"> · </span> : null}
        </span>
      ))}
    </p>
  );
}

/**
 * Turno que puede ir con una persona más en una clase de día y turno cuyo lugar ocupa esa persona.
 * Ese día el otro turno no hace falta y la persona de más no sale como de más.
 */
export function TurnoDoble({
  titulo = 'Si un turno va con una persona más',
  cuando,
  tipos,
  personas,
  valor,
  onChange,
}: {
  /** Rótulo del grupo; en Reglas, la clase de día. */
  titulo?: string;
  /** «los sábados y domingos» */
  cuando: string;
  tipos: TipoCobertura[];
  personas: Record<string, number>;
  valor: { tipo: string; reemplaza: string } | null;
  onChange: (v: { tipo: string; reemplaza: string } | null) => void;
}) {
  const id = useId();
  const doble = tipos.find((t) => t.id === valor?.tipo);
  const otros = tipos.filter((t) => t.id !== valor?.tipo);
  const cubierto = otros.find((t) => t.id === valor?.reemplaza) ?? otros[0];
  const sinGente = cubierto && (personas[cubierto.id] ?? 0) === 0;
  return (
    <div className={s.doble} role="group" aria-labelledby={id}>
      <p id={id} className={s.dobleTitulo}>
        {titulo}
      </p>
      <div className={s.dobleCampos}>
        <SelectField
          label="Turno"
          value={valor?.tipo ?? ''}
          onChange={(e) => {
            const tipo = e.target.value;
            if (!tipo) return onChange(null);
            const resto = tipos.filter((t) => t.id !== tipo);
            const sigue = resto.find((t) => t.id === valor?.reemplaza) ?? resto[0];
            onChange(sigue ? { tipo, reemplaza: sigue.id } : null);
          }}
        >
          <option value="">Ninguno</option>
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Ocupa el lugar del"
          value={doble ? cubierto?.id : ''}
          disabled={!doble}
          onChange={(e) => doble && onChange({ tipo: doble.id, reemplaza: e.target.value })}
        >
          {doble ? null : <option value="">Elige antes el turno</option>}
          {otros.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </SelectField>
      </div>
      {doble && cubierto ? (
        <p className={cx(s.dobleNota, sinGente && s.dobleAviso)}>
          {sinGente
            ? `El ${turnoDe(cubierto.nombre)} no lleva a nadie ${cuando}: no hay lugar que ocupar.`
            : `Ese día no hace falta el ${turnoDe(cubierto.nombre)} y la segunda persona del ${turnoDe(doble.nombre)} no sale como de más.`}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Editor de la cobertura de una unidad y estamento (S17, S19): cuántas personas lleva cada tipo
 * de turno entre semana, el fin de semana y en festivo. La definen el director y los jefes. Debajo
 * de cada clase de día dice cuánta gente hay a la vez de mañana, de tarde y de noche, y avisa si
 * una franja se queda sin nadie.
 */
export function EditorCobertura({
  unidad,
  estamento,
  tipos,
  inicial,
  reemplazos: reemplazosIniciales = {},
  festivosComoFinde = true,
  desde,
  onGuardar,
}: {
  unidad: string;
  estamento: string;
  tipos: TipoCobertura[];
  inicial: ValoresCobertura;
  reemplazos?: ReemplazosCobertura;
  festivosComoFinde?: boolean;
  /** Fecha desde la que se aplica, AAAA-MM-DD. */
  desde: string;
  onGuardar?: (v: { valores: ValoresCobertura; reemplazos: ReemplazosCobertura; festivosComoFinde: boolean; desde: string }) => void;
}) {
  const id = useId();
  const [valores, setValores] = useState(inicial);
  const [reemplazos, setReemplazos] = useState<ReemplazosCobertura>(reemplazosIniciales);
  const [comoFinde, setComoFinde] = useState(festivosComoFinde);
  const [fecha, setFecha] = useState(desde);

  const deClase = (clase: ClaseDia) => valores[clase === 'festivo' && comoFinde ? 'fin_de_semana' : clase];
  const huecos = CLASES_DIA.flatMap(({ clase, titulo }) =>
    personasALaVez(tipos, deClase(clase))
      .filter((d) => d.personas === 0)
      .map((d) => `${titulo.toLowerCase()}, de ${d.momento}`),
  );

  return (
    <form
      className={s.editor}
      aria-labelledby={id}
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onGuardar?.({ valores, reemplazos, festivosComoFinde: comoFinde, desde: fecha });
      }}
    >
      <div className={s.cabecera}>
        <h3 id={id} className={s.titulo}>
          Cobertura de {unidad}
        </h3>
        <p className={s.subtitulo}>{estamento}. Cuántas personas lleva cada turno. La definen el director y los jefes.</p>
      </div>

      <div className={s.clases}>
        {CLASES_DIA.map(({ clase, titulo, cuando }) => {
          const sigueAlFinde = clase === 'festivo' && comoFinde;
          return (
            <fieldset key={clase} className={s.clase}>
              <legend className={s.claseTitulo}>{titulo}</legend>
              {clase === 'festivo' ? (
                <Switch
                  label="Igual que sábados y domingos"
                  description={sigueAlFinde ? 'Los festivos que caen entre semana llevan la gente del fin de semana.' : undefined}
                  checked={comoFinde}
                  onCheckedChange={setComoFinde}
                />
              ) : null}
              {sigueAlFinde ? null : (
                <ul className={s.filas}>
                  {tipos.map((t) => (
                    <li key={t.id} className={s.fila}>
                      <span aria-hidden="true">
                        <EtiquetaTurno sigla={t.sigla} color={t.color} size="sm" />
                      </span>
                      <span className={s.tipo}>
                        <span className={s.tipoNombre}>{t.nombre}</span>
                        <span className={s.horario}>
                          {t.inicio} a {horaDeSalida(t)}
                          {t.minutos >= 1440 ? ' del día siguiente' : ''}
                        </span>
                      </span>
                      <Contador
                        label={`${t.nombre}, ${titulo.toLowerCase()}`}
                        value={valores[clase][t.id] ?? 0}
                        onChange={(v) => setValores((prev) => ({ ...prev, [clase]: { ...prev[clase], [t.id]: v } }))}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {sigueAlFinde ? null : (
                <TurnoDoble
                  cuando={cuando}
                  tipos={tipos}
                  personas={valores[clase]}
                  valor={reemplazos[clase] ?? null}
                  onChange={(v) => setReemplazos((prev) => ({ ...prev, [clase]: v }))}
                />
              )}
              <ResumenALaVez datos={personasALaVez(tipos, deClase(clase))} />
            </fieldset>
          );
        })}
      </div>

      {huecos.length > 0 ? (
        <Banner tone="warning" title={huecos.length === 1 ? 'Una franja se queda sin nadie' : `${huecos.length} franjas se quedan sin nadie`}>
          <p>{`${mayuscula(huecos.join('; '))}. Si es lo previsto, puedes guardar igual.`}</p>
        </Banner>
      ) : null}

      <div className={s.pie}>
        <TextField
          label="Se aplica desde"
          type="date"
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          hint="Lo de antes queda como historia."
          className={s.fecha}
        />
        <Button type="submit" variant="primary">
          Guardar cobertura
        </Button>
      </div>
    </form>
  );
}
