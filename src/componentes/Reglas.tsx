'use client';

// Reglas de la unidad (S18): una tarjeta por regla y el formulario para crearla o cambiarla.

import { useState } from 'react';
import { Scale } from 'lucide-react';
import { useFocoEnError } from '@/lib/foco';
import { horas } from '@/lib/formato';
import { DUREZA, REGLA, type ClaveRegla, type Dureza } from '@/lib/reglas';
import { Badge } from './Badge';
import { Banner, EmptyState } from './Banner';
import { Button } from './Button';
import { SegmentedControl, Switch } from './Controls';
import { SelectField, TextField } from './Field';
import s from './Formularios.module.css';
import r from './Reglas.module.css';

export interface ReglaVista {
  id: string;
  clave: ClaveRegla;
  minutos: number;
  dureza: Dureza;
  compensable: boolean;
  fuente: string | null;
  /** «Desde el 1 de enero de 2027» o «Del 1 de enero al 30 de junio de 2027» */
  vigencia: string | null;
  activa: boolean;
  /** «En esta unidad, para Medicina» o «En todo el centro» */
  donde: string;
  editable: boolean;
}

export function ListaReglas({ reglas, onEditar }: { reglas: ReglaVista[]; onEditar?: (id: string) => void }) {
  if (!reglas.length)
    return (
      <EmptyState icon={<Scale />} title="Aún no hay reglas">
        Sin reglas, el cuadrante no avisa de descansos cortos ni de turnos demasiado seguidos.
      </EmptyState>
    );
  return (
    <ul className={r.lista}>
      {reglas.map((x) => (
        <li key={x.id} className={r.tarjeta}>
          <div className={r.cabeza}>
            <span className={r.nombre}>{REGLA[x.clave].nombre}</span>
            <span className={r.insignias}>
              <Badge tone={x.dureza === 'absoluta' ? 'danger' : x.dureza === 'relativa' ? 'warning' : 'neutral'}>{DUREZA[x.dureza].nombre}</Badge>
              {!x.activa ? <Badge tone="neutral">Desactivada</Badge> : null}
            </span>
          </div>
          <p className={r.valor}>
            <span className="num">{horas(x.minutos)}</span>
            {x.clave === 'descanso_entre_turnos' ? ' de descanso como mínimo' : ' seguidas como máximo'}
            {x.dureza === 'relativa' && x.compensable ? ' · se compensa' : ''}
          </p>
          <p className={r.detalle}>
            {x.donde}
            {x.vigencia ? ` · ${x.vigencia}` : ''}
          </p>
          {x.fuente ? <p className={r.detalle}>Fuente: {x.fuente}</p> : null}
          {x.editable && onEditar ? (
            <div>
              <Button size="sm" variant="secondary" onClick={() => onEditar(x.id)}>
                Cambiar
              </Button>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export interface ReglaEditada {
  clave: ClaveRegla;
  minutos: number;
  dureza: Dureza;
  compensable: boolean;
  fuente: string;
  desde: string;
  hasta: string;
  activa: boolean;
  /** Vale para todos los estamentos de la unidad, no solo para el de quien la pone. */
  todos: boolean;
}

export function FormRegla({
  inicial,
  estamento,
  nueva,
  errorServidor,
  enviando = false,
  onGuardar,
}: {
  inicial: ReglaEditada;
  /** «Medicina» */
  estamento: string;
  nueva: boolean;
  errorServidor?: string;
  enviando?: boolean;
  onGuardar?: (v: ReglaEditada) => void;
}) {
  const [v, setV] = useState(inicial);
  const [texto, setTexto] = useState(inicial.minutos ? String(inicial.minutos / 60).replace('.', ',') : '');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const valor = /^\d{1,3}([,.]\d{1,2})?$/.test(texto.trim()) ? Math.round(Number(texto.trim().replace(',', '.')) * 60) : null;
  const errValor = intentado && !valor ? `Escribe las horas: por ejemplo, ${REGLA[v.clave].ejemplo}.` : undefined;
  const errFechas = v.desde && v.hasta && v.hasta < v.desde ? 'La fecha final no puede ser anterior a la inicial.' : undefined;
  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label={nueva ? 'Nueva regla' : 'Cambiar la regla'}
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (!valor || errFechas) {
          setFallos((n) => n + 1);
          return;
        }
        onGuardar?.({ ...v, minutos: valor, fuente: v.fuente.trim() });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <SelectField label="Regla" value={v.clave} disabled={!nueva} onChange={(e) => setV({ ...v, clave: e.target.value as ClaveRegla })} hint={REGLA[v.clave].ayuda}>
        {(Object.keys(REGLA) as ClaveRegla[]).map((k) => (
          <option key={k} value={k}>
            {REGLA[k].nombre}
          </option>
        ))}
      </SelectField>
      <TextField label={REGLA[v.clave].valor} required inputMode="decimal" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} error={errValor} />
      <SegmentedControl
        label="Qué hace si se incumple"
        items={(Object.keys(DUREZA) as Dureza[]).map((d) => ({ value: d, label: DUREZA[d].nombre }))}
        value={v.dureza}
        onValueChange={(d) => setV({ ...v, dureza: d as Dureza })}
      />
      <p className={s.resumen}>{DUREZA[v.dureza].ayuda}</p>
      {v.dureza === 'relativa' ? (
        <Switch
          label="Se compensa"
          description="El incumplimiento queda pendiente de compensar hasta que el jefe lo marca."
          checked={v.compensable}
          onCheckedChange={(c) => setV({ ...v, compensable: c })}
        />
      ) : null}
      <TextField label="Fuente (opcional)" maxLength={200} value={v.fuente} onChange={(e) => setV({ ...v, fuente: e.target.value })} placeholder="Convenio colectivo, artículo 23" />
      <div className={s.par}>
        <TextField label="Vale desde (opcional)" type="date" value={v.desde} onChange={(e) => setV({ ...v, desde: e.target.value })} />
        <TextField label="Hasta (opcional)" type="date" value={v.hasta} onChange={(e) => setV({ ...v, hasta: e.target.value })} error={errFechas} />
      </div>
      <Switch label={`Para todos los estamentos, no solo ${estamento}`} checked={v.todos} onCheckedChange={(c) => setV({ ...v, todos: c })} />
      {!nueva ? <Switch label="Activa" description={v.activa ? undefined : 'Desactivada, no se evalúa.'} checked={v.activa} onCheckedChange={(c) => setV({ ...v, activa: c })} /> : null}
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          {nueva ? 'Crear la regla' : 'Guardar'}
        </Button>
      </div>
    </form>
  );
}
