'use client';

// Reglas de la unidad (S18): una tarjeta por regla, el formulario para crearla o cambiarla y la
// guardia doble, que dice qué turno deja de hacer falta cuando otro va con una persona más.

import { useState } from 'react';
import { Scale } from 'lucide-react';
import { useFocoEnError } from '@/lib/foco';
import { horas } from '@/lib/formato';
import { clasesDe, DUREZA, REGLA, type ClaveRegla, type Dureza, type FilaDoble } from '@/lib/reglas';
import { Badge } from './Badge';
import { Banner, EmptyState } from './Banner';
import { Button } from './Button';
import { TurnoDoble, type TipoCobertura } from './Cobertura';
import { SegmentedControl, Switch } from './Controls';
import { SelectField, TextField } from './Field';
import s from './Formularios.module.css';
import r from './Reglas.module.css';

export interface ReglaVista {
  id: string;
  clave: ClaveRegla;
  /** En las de horas y en el descanso después de un turno. */
  minutos: number;
  /** En el máximo al mes. */
  veces?: number;
  /** En el descanso después de un turno: las mañanas que caen en él cuentan como trabajadas. */
  valorado?: boolean;
  /** En la de compañía: a quién, en qué turno y qué turno deja de hacer falta con la segunda persona. */
  persona?: string;
  sigla?: string;
  doble?: string | null;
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
            {x.clave === 'acompanado' ? (
              `${x.persona ?? 'Alguien'} necesita compañía en la ${x.sigla ?? 'guardia'}`
            ) : x.clave === 'descanso_tras_turno' ? (
              <>
                <span className="num">{horas(x.minutos)}</span> de descanso después del {x.sigla ?? 'turno'}
                {x.valorado ? '; las mañanas que caen en él cuentan como trabajadas' : ''}
              </>
            ) : x.clave === 'maximo_al_mes' ? (
              <>
                {x.sigla ?? 'Ese turno'}: <span className="num">{x.veces ?? 0}</span> {x.veces === 1 ? 'vez' : 'veces'} al mes como máximo
              </>
            ) : (
              <>
                <span className="num">{horas(x.minutos)}</span>
                {x.clave === 'descanso_entre_turnos' ? ' de descanso como mínimo' : ' seguidas como máximo'}
              </>
            )}
            {x.dureza === 'relativa' && x.compensable ? ' · se compensa' : ''}
          </p>
          {x.doble ? <p className={r.detalle}>{x.doble}</p> : null}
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
  /** En el máximo al mes. */
  veces: number;
  /** En el descanso después de un turno. */
  valorado: boolean;
  /** En la de compañía. */
  personaId: string;
  tipoId: string;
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
  equipo,
  tipos,
  nueva,
  errorServidor,
  enviando = false,
  onGuardar,
}: {
  inicial: ReglaEditada;
  /** «Medicina» */
  estamento: string;
  /** Para la de compañía. */
  equipo: Array<{ id: string; nombre: string }>;
  tipos: Array<{ id: string; sigla: string; nombre: string }>;
  nueva: boolean;
  errorServidor?: string;
  enviando?: boolean;
  onGuardar?: (v: ReglaEditada) => void;
}) {
  const [v, setV] = useState(inicial);
  const [texto, setTexto] = useState(inicial.minutos ? String(inicial.minutos / 60).replace('.', ',') : '');
  const [veces, setVeces] = useState(inicial.veces ? String(inicial.veces) : '');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const forma = REGLA[v.clave].forma;
  const deHoras = REGLA[v.clave].horas;
  const conTipo = forma !== 'horas';
  const valor = /^\d{1,3}([,.]\d{1,2})?$/.test(texto.trim()) ? Math.round(Number(texto.trim().replace(',', '.')) * 60) : null;
  const nVeces = /^\d{1,2}$/.test(veces.trim()) && Number(veces) > 0 ? Number(veces) : null;
  const errValor = intentado && deHoras && !valor ? `Escribe las horas: por ejemplo, ${deHoras.ejemplo}.` : undefined;
  const errVeces = intentado && forma === 'al_mes' && !nVeces ? 'Escribe cuántas veces: por ejemplo, 3.' : undefined;
  const errPersona = intentado && forma === 'compania' && !v.personaId ? 'Elige a la persona.' : undefined;
  const errTipo = intentado && conTipo && !v.tipoId ? 'Elige el turno.' : undefined;
  const errFechas = v.desde && v.hasta && v.hasta < v.desde ? 'La fecha final no puede ser anterior a la inicial.' : undefined;
  const selectorTipo = (
    <SelectField label="Turno" required value={v.tipoId} onChange={(e) => setV({ ...v, tipoId: e.target.value })} error={errTipo}>
      <option value="">Elige el turno</option>
      {tipos.map((t) => (
        <option key={t.id} value={t.id}>
          {t.sigla} · {t.nombre}
        </option>
      ))}
    </SelectField>
  );
  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label={nueva ? 'Nueva regla' : 'Cambiar la regla'}
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if ((deHoras && !valor) || (forma === 'al_mes' && !nVeces) || (forma === 'compania' && !v.personaId) || (conTipo && !v.tipoId) || errFechas) {
          setFallos((n) => n + 1);
          return;
        }
        onGuardar?.({ ...v, minutos: deHoras ? valor! : 0, veces: forma === 'al_mes' ? nVeces! : 0, fuente: v.fuente.trim() });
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
      {forma === 'horas' && deHoras ? (
        <TextField label={deHoras.valor} required inputMode="decimal" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} error={errValor} />
      ) : forma === 'compania' ? (
        <div className={s.par}>
          <SelectField label="Persona" required value={v.personaId} onChange={(e) => setV({ ...v, personaId: e.target.value })} error={errPersona}>
            <option value="">Elige a la persona</option>
            {equipo.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </SelectField>
          {selectorTipo}
        </div>
      ) : forma === 'tras_turno' && deHoras ? (
        <>
          <div className={s.par}>
            {selectorTipo}
            <TextField label={deHoras.valor} required inputMode="decimal" autoComplete="off" value={texto} onChange={(e) => setTexto(e.target.value)} error={errValor} />
          </div>
          <Switch
            label="Cuenta como trabajado"
            description="Las mañanas de jornada ordinaria que caen en ese descanso cuentan como trabajadas (permiso valorado)."
            checked={v.valorado}
            onCheckedChange={(c) => setV({ ...v, valorado: c })}
          />
        </>
      ) : (
        <div className={s.par}>
          {selectorTipo}
          <TextField label="Veces al mes como máximo" required inputMode="numeric" autoComplete="off" value={veces} onChange={(e) => setVeces(e.target.value)} error={errVeces} />
        </div>
      )}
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
      {forma === 'horas' ? <Switch label={`Para todos los estamentos, no solo ${estamento}`} checked={v.todos} onCheckedChange={(c) => setV({ ...v, todos: c })} /> : null}
      {!nueva ? <Switch label="Activa" description={v.activa ? undefined : 'Desactivada, no se evalúa.'} checked={v.activa} onCheckedChange={(c) => setV({ ...v, activa: c })} /> : null}
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          {nueva ? 'Crear la regla' : 'Guardar'}
        </Button>
      </div>
    </form>
  );
}

/**
 * La guardia doble de la unidad: en cada clase de día, el turno que puede ir con una persona más y
 * el turno cuyo lugar ocupa esa persona. Sale de la cobertura vigente.
 */
export function GuardiaDoble({ filas, sigla, onCambiar }: { filas: FilaDoble[]; sigla: (id: string) => string; onCambiar?: () => void }) {
  if (!filas.length) return <p className={r.detalle}>La unidad aún no tiene definida su cobertura.</p>;
  return (
    <div className={r.tarjeta}>
      <ul className={r.clases}>
        {clasesDe(filas).map(({ clase, titulo }) => {
          const f = filas.find((x) => x.clase === clase && x.reemplaza);
          return (
            <li key={clase ?? '*'} className={r.valor}>
              <span className={r.nombre}>{titulo}:</span>{' '}
              {f?.reemplaza ? `con dos en la ${sigla(f.tipo)}, la segunda persona ocupa el lugar del ${sigla(f.reemplaza)}.` : 'ningún turno ocupa el lugar de otro.'}
            </li>
          );
        })}
      </ul>
      {onCambiar ? (
        <div>
          <Button size="sm" variant="secondary" onClick={onCambiar}>
            Cambiar
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Cambia la guardia doble de cada clase de día. Lo demás de la cobertura no se toca. */
export function FormGuardiaDoble({
  filas,
  tipos,
  enviando = false,
  errorServidor,
  onGuardar,
}: {
  filas: FilaDoble[];
  tipos: TipoCobertura[];
  enviando?: boolean;
  errorServidor?: string;
  onGuardar?: (filas: FilaDoble[]) => void;
}) {
  const clases = clasesDe(filas);
  const clave = (c: FilaDoble['clase']) => c ?? '*';
  const [valores, setValores] = useState<Record<string, { tipo: string; reemplaza: string } | null>>(() =>
    Object.fromEntries(
      clases.map(({ clase }) => {
        const f = filas.find((x) => x.clase === clase && x.reemplaza);
        return [clave(clase), f?.reemplaza ? { tipo: f.tipo, reemplaza: f.reemplaza } : null];
      }),
    ),
  );
  return (
    <form
      className={s.form}
      noValidate
      aria-label="Cambiar la guardia doble"
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar?.(
          filas.map((f) => {
            const d = valores[clave(f.clase)];
            return { ...f, reemplaza: d && d.tipo === f.tipo ? d.reemplaza : null };
          }),
        );
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <p className={s.resumen}>La segunda persona de ese turno no sale como de más y ese día el otro turno no hace falta. Vale desde hoy; lo de antes queda como historia.</p>
      {clases.map(({ clase, titulo, cuando }) => {
        const deClase = filas.filter((f) => f.clase === clase);
        return (
          <TurnoDoble
            key={clave(clase)}
            titulo={titulo}
            cuando={cuando}
            tipos={tipos.filter((t) => deClase.some((f) => f.tipo === t.id))}
            personas={Object.fromEntries(deClase.map((f) => [f.tipo, f.requeridas]))}
            valor={valores[clave(clase)] ?? null}
            onChange={(v) => setValores((prev) => ({ ...prev, [clave(clase)]: v }))}
          />
        );
      })}
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          Guardar
        </Button>
      </div>
    </form>
  );
}
