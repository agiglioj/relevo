'use client';

// Las piezas de una unidad que reparte las guardias según lo que pide cada uno (S21, S22): lo que
// pide cada persona para el mes, su reducción de jornada, lo que pide el equipo frente a lo que
// hace falta, la cuenta del mes de cada uno y el reparto del año.

import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { cx } from '@/lib/cx';
import { primerDia, textoPeriodo } from '@/lib/fechas';
import { horas } from '@/lib/formato';
import { Banner } from './Banner';
import { Button } from './Button';
import { Contador, SegmentedControl } from './Controls';
import { TextField } from './Field';
import s from './Guardias.module.css';

export interface Peticion {
  min: number;
  max: number;
  nota: string;
}

const GUARDIAS = { una: 'Una guardia', varias: 'guardias' };

/** «de 4 a 5», «4» o «ninguna». */
export function textoPeticion(p: Pick<Peticion, 'min' | 'max'>): string {
  if (p.max === 0) return 'ninguna';
  return p.min === p.max ? String(p.max) : `de ${p.min} a ${p.max}`;
}

const PERIODOS = [
  { value: 'mes', label: 'Mensual' },
  { value: 'anio', label: 'Anual' },
];

/** Lo que queda del año desde un mes: «para todo 2027», «de abril a diciembre de 2027» o «en diciembre de 2027». */
export function todoElAnio(anio: number, desde: number): string {
  return textoPeriodo(primerDia(anio, desde), `${anio}-12-31`);
}

/** «cada mes de 2027», «cada mes de abril a diciembre de 2027» o, si solo queda diciembre, «en diciembre de 2027». */
export function cadaMes(anio: number, desde: number): string {
  if (desde === 1) return `cada mes de ${anio}`;
  return desde === 12 ? todoElAnio(anio, desde) : `cada mes ${todoElAnio(anio, desde)}`;
}

/**
 * Cuántas guardias pide alguien: el mínimo, el máximo y una nota para quien hace el cuadrante,
 * para un mes o para lo que queda del año (lo mismo cada mes).
 */
export function FormPeticion({
  mes,
  mesNum,
  anio,
  desdeAnual,
  inicial,
  inicialAnual,
  otra,
  enviando = false,
  errorServidor,
  onGuardar,
}: {
  /** «enero» */
  mes: string;
  mesNum: number;
  anio: number;
  /** El primer mes de lo anual: el primero del año que no ha empezado. */
  desdeAnual: number;
  inicial: Peticion | null;
  /** Pide lo mismo cada mes de lo anual. */
  inicialAnual: boolean;
  /** Si lo cambia quien gestiona, el nombre de la persona. */
  otra?: string;
  enviando?: boolean;
  errorServidor?: string;
  onGuardar: (v: Peticion & { anual: boolean }) => void;
}) {
  const [min, setMin] = useState(inicial?.min ?? 0);
  const [max, setMax] = useState(inicial?.max ?? 0);
  const [nota, setNota] = useState(inicial?.nota ?? '');
  // En diciembre, si ya no queda otro mes del año por empezar, anual y mensual son lo mismo.
  const conAnual = !(mesNum === 12 && desdeAnual === 12);
  const [periodo, setPeriodo] = useState(conAnual && inicialAnual ? 'anio' : 'mes');
  return (
    <form
      className={s.form}
      noValidate
      aria-label={otra ? `Guardias que pide ${otra}` : 'Las guardias que pides'}
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar({ min, max, nota: nota.trim(), anual: conAnual && periodo === 'anio' });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <div className={s.par}>
        <div className={s.campo}>
          <span className={s.etiqueta} aria-hidden="true">
            Mínimo
          </span>
          <Contador
            label={`Mínimo de guardias en ${mes}`}
            que={GUARDIAS}
            value={min}
            min={0}
            max={31}
            onChange={(v) => {
              setMin(v);
              if (v > max) setMax(v);
            }}
          />
        </div>
        <div className={s.campo}>
          <span className={s.etiqueta} aria-hidden="true">
            Máximo
          </span>
          <Contador
            label={`Máximo de guardias en ${mes}`}
            que={GUARDIAS}
            value={max}
            min={0}
            max={31}
            onChange={(v) => {
              setMax(v);
              if (v < min) setMin(v);
            }}
          />
        </div>
      </div>
      <TextField
        label="Nota (opcional)"
        maxLength={300}
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        hint={otra ? 'La ve la persona y quien hace el cuadrante.' : 'Por ejemplo, una semana en que no puedes. La ve quien hace el cuadrante.'}
      />
      {conAnual ? (
        <div className={s.campo}>
          <SegmentedControl label="Para cuándo" value={periodo} onValueChange={setPeriodo} items={PERIODOS} />
          <p className={s.resumen}>
            {periodo === 'anio' ? `Lo mismo ${cadaMes(anio, desdeAnual)}; cada mes se puede cambiar después.` : `Solo para ${mes} de ${anio}.`}
          </p>
        </div>
      ) : null}
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          Guardar
        </Button>
      </div>
    </form>
  );
}

export interface ReduccionVista {
  porcentaje: number;
  /** «del 1 de enero al 31 de diciembre de 2027» */
  periodo: string;
}

/**
 * El porcentaje de reducción de jornada, para un mes o para lo que queda del año: anual, la bolsa
 * es de las mañanas de todo el periodo y se gasta más un mes que otro.
 */
export function FormReduccion({
  mes,
  mesNum,
  anio,
  desdeAnual,
  inicial,
  inicialAnual,
  enviando = false,
  errorServidor,
  onGuardar,
}: {
  /** «enero» */
  mes: string;
  mesNum: number;
  anio: number;
  /** El primer mes de lo anual: el primero del año que no ha empezado. */
  desdeAnual: number;
  inicial: number;
  inicialAnual: boolean;
  enviando?: boolean;
  errorServidor?: string;
  onGuardar: (v: { porcentaje: number; anual: boolean }) => void;
}) {
  const [texto, setTexto] = useState(inicial ? String(inicial).replace('.', ',') : '');
  const conAnual = !(mesNum === 12 && desdeAnual === 12);
  const [periodo, setPeriodo] = useState(conAnual && inicialAnual ? 'anio' : 'mes');
  const rango = todoElAnio(anio, desdeAnual);
  const [intentado, setIntentado] = useState(false);
  const valor = texto.trim() === '' ? 0 : Number(texto.replace(',', '.'));
  const mal = !Number.isFinite(valor) || valor < 0 || valor >= 100;
  return (
    <form
      className={s.form}
      noValidate
      aria-label="Reducción de jornada"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (mal) return;
        onGuardar({ porcentaje: Math.round(valor * 100) / 100, anual: conAnual && periodo === 'anio' });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <TextField
        label="Porcentaje de reducción"
        inputMode="decimal"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        error={intentado && mal ? 'Escribe un número de 0 a 99.' : undefined}
        hint="De tus horas de mañana del periodo. Con 0, ese periodo queda sin reducción."
      />
      {conAnual ? (
        <div className={s.campo}>
          <SegmentedControl label="Para cuándo" value={periodo} onValueChange={setPeriodo} items={PERIODOS} />
          <p className={s.resumen}>
            {periodo === 'anio' ? `${rango[0].toUpperCase()}${rango.slice(1)}: puedes gastar más días un mes que otro.` : `Solo para ${mes} de ${anio}.`}
          </p>
        </div>
      ) : null}
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          Guardar
        </Button>
      </div>
    </form>
  );
}

export interface FilaPeticionEquipo {
  id: string;
  nombre: string;
  peticion: Peticion | null;
  /** Pide lo mismo cada mes de lo que queda del año. */
  anual: boolean;
  /** El porcentaje de reducción del mes, o null. */
  reduccion: number | null;
  /** Días de reducción del mes: aprobados y por aprobar. */
  diasReduccion: { aprobados: number; pendientes: number };
}

/** Lo que pide cada persona del equipo para el mes, para quien hace el cuadrante. */
export function TablaPeticiones({ filas, mes, onCambiar }: { filas: FilaPeticionEquipo[]; mes: string; onCambiar?: (id: string) => void }) {
  return (
    <div className={s.marco}>
      <table className={s.tabla}>
        <caption>Guardias que pide cada persona en {mes}, con su reducción de jornada</caption>
        <thead>
          <tr>
            <th scope="col">Persona</th>
            <th scope="col">Guardias</th>
            <th scope="col">Reducción</th>
            <th scope="col">
              <abbr title="Días de reducción del mes">Días de reducción</abbr>
            </th>
            {onCambiar ? (
              <th scope="col" className={s.accion}>
                <span className="sr-only">Cambiar</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row">
                {f.nombre}
                {f.peticion?.nota ? <span className={s.sub}>{f.peticion.nota}</span> : null}
              </th>
              <td className={cx('num', !f.peticion && s.cero)}>{f.peticion ? textoPeticion(f.peticion) : 'Sin pedir'}</td>
              <td className={cx('num', !f.reduccion && s.cero)}>{f.reduccion ? `${String(f.reduccion).replace('.', ',')} %` : '—'}</td>
              <td className={cx('num', !f.diasReduccion.aprobados && !f.diasReduccion.pendientes && s.cero)}>
                {f.diasReduccion.aprobados || f.diasReduccion.pendientes ? f.diasReduccion.aprobados : '—'}
                {f.diasReduccion.pendientes ? <span className={s.sub}>{f.diasReduccion.pendientes} por aprobar</span> : null}
              </td>
              {onCambiar ? (
                <td className={s.accion}>
                  <Button size="sm" variant="ghost" icon={<Pencil aria-hidden="true" />} onClick={() => onCambiar(f.id)} aria-label={`Cambiar lo que pide ${f.nombre}`}>
                    Cambiar
                  </Button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface FilaCuenta {
  id: string;
  nombre: string;
  trabajados: number;
  valorados: number;
  reduccion: number;
  ausencias: number;
  sinJustificar: number;
  guardias: number;
  /** Lo que pidió, si pidió. */
  pidio: { min: number; max: number } | null;
  /** Módulos y demás turnos que se pagan aparte. */
  otros: number;
  /** La bolsa de reducción de su periodo y lo gastado, en minutos; null sin reducción. */
  bolsa: { total: number; usada: number; porcentaje: number } | null;
}

/** La cuenta del mes de cada persona: qué fue cada día laborable, sus guardias y su bolsa de reducción. */
export function TablaCuenta({ filas, mes }: { filas: FilaCuenta[]; mes: string }) {
  const cifra = (n: number, aviso = false) => <td className={cx('num', n === 0 && s.cero, aviso && n > 0 && s.aviso)}>{n}</td>;
  return (
    <div className={s.marco}>
      <table className={s.tabla}>
        <caption>Cuenta de {mes}, persona por persona</caption>
        <thead>
          <tr>
            <th scope="col">Persona</th>
            <th scope="col">Mañanas</th>
            <th scope="col">
              <abbr title="Días de descanso tras una guardia que cuentan como trabajados">Descanso</abbr>
            </th>
            <th scope="col">
              <abbr title="Días de reducción de jornada">Reducción</abbr>
            </th>
            <th scope="col">Ausencias</th>
            <th scope="col">
              <abbr title="Días laborables sin turno ni motivo">Sin justificar</abbr>
            </th>
            <th scope="col">Guardias</th>
            <th scope="col">
              <abbr title="Módulos de tarde y demás turnos que se pagan aparte">Módulos</abbr>
            </th>
            <th scope="col">
              <abbr title="Horas de reducción gastadas de la bolsa de su periodo">Bolsa de reducción</abbr>
            </th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row">{f.nombre}</th>
              {cifra(f.trabajados)}
              {cifra(f.valorados)}
              {cifra(f.reduccion)}
              {cifra(f.ausencias)}
              {cifra(f.sinJustificar, true)}
              <td className={cx('num', f.guardias === 0 && s.cero)}>
                {f.guardias}
                {f.pidio ? <span className={s.sub}>pidió {textoPeticion(f.pidio)}</span> : null}
              </td>
              {cifra(f.otros)}
              <td className={cx('num', !f.bolsa && s.cero)}>
                {f.bolsa ? (
                  <>
                    {horas(f.bolsa.usada)} de {horas(f.bolsa.total)}
                    <span className={s.sub}>{String(f.bolsa.porcentaje).replace('.', ',')} %</span>
                  </>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface FilaReparto {
  id: string;
  nombre: string;
  guardias: number;
  /** Lo que hizo y lo que le tocaba en proporción a sus guardias, por clase de día. */
  clases: Array<{ hechas: number; justo: number }>;
}

const MENOS = '−';
function desvio(n: number): string {
  const r = Math.round(n * 10) / 10;
  if (Math.abs(r) < 0.05) return '0';
  return `${r < 0 ? MENOS : '+'}${String(Math.abs(r)).replace('.', ',')}`;
}

/** El reparto del año: viernes, sábados, domingos y festivos de cada uno frente a lo que le toca por sus guardias. */
export function TablaReparto({ filas, desde }: { filas: FilaReparto[]; desde: string }) {
  const titulos = ['Viernes', 'Sábados', 'Domingos', 'Festivos'];
  return (
    <div className={s.marco}>
      <table className={s.tabla}>
        <caption>Reparto de las guardias {desde}</caption>
        <thead>
          <tr>
            <th scope="col">Persona</th>
            <th scope="col">Guardias</th>
            {titulos.map((t) => (
              <th key={t} scope="col">
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row">{f.nombre}</th>
              <td className="num">{f.guardias}</td>
              {f.clases.map((c, i) => {
                const d = c.hechas - c.justo;
                return (
                  <td key={titulos[i]} className={cx('num', c.hechas === 0 && c.justo < 0.5 && s.cero)}>
                    {c.hechas}
                    <span className={cx(s.sub, Math.abs(d) >= 1 && s.aviso)}>{desvio(d)}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
