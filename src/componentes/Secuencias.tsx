'use client';

// Secuencias de turnos (S19): un patrón que se repite (G24, libre, libre…) y el formulario para
// armarlo paso a paso. Cada paso es un tipo de turno o un día libre.

import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useFocoEnError } from '@/lib/foco';
import type { ColorTurno } from '@/lib/turnos';
import { Banner } from './Banner';
import { Button, IconButton } from './Button';
import { Switch } from './Controls';
import { EtiquetaTurno } from './EtiquetaTurno';
import { SelectField, TextField } from './Field';
import s from './Formularios.module.css';
import q from './Secuencias.module.css';

export interface TipoPaso {
  id: string;
  sigla: string;
  color: ColorTurno;
  nombre: string;
}

/** Los pasos en fila: la sigla de cada tipo o «L» para un día libre. */
export function PasosSecuencia({ pasos, tipos }: { pasos: Array<string | null>; tipos: TipoPaso[] }) {
  return (
    <ol className={q.pasos} aria-label={`${pasos.length} ${pasos.length === 1 ? 'día' : 'días'} que se repiten`}>
      {pasos.map((p, i) => {
        const t = p ? tipos.find((x) => x.id === p) : undefined;
        return (
          <li key={i} className={q.paso}>
            {t ? <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} size="sm" /> : <span className={q.libre} aria-label="Libre">L</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function FormSecuencia({
  tipos,
  inicial,
  errorServidor,
  enviando = false,
  onGuardar,
}: {
  tipos: TipoPaso[];
  inicial: { nombre: string; pasos: Array<string | null>; finDeSemana?: boolean };
  errorServidor?: string;
  enviando?: boolean;
  onGuardar?: (v: { nombre: string; pasos: Array<string | null>; finDeSemana: boolean }) => void;
}) {
  const [nombre, setNombre] = useState(inicial.nombre);
  const [finDeSemana, setFinDeSemana] = useState(inicial.finDeSemana ?? true);
  const [pasos, setPasos] = useState<Array<string | null>>(inicial.pasos.length ? inicial.pasos : [tipos[0]?.id ?? null, null, null]);
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const errNombre = intentado && !nombre.trim() ? 'Ponle un nombre: por ejemplo, «Guardia cada tres días».' : undefined;
  const sinTurnos = pasos.every((p) => !p);
  const LIBRE = '__libre__';
  const mover = (i: number, d: -1 | 1) => {
    const n = [...pasos];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    setPasos(n);
  };
  return (
    <form
      ref={formRef}
      className={s.form}
      noValidate
      aria-label="Secuencia"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (!nombre.trim() || sinTurnos) {
          setFallos((n) => n + 1);
          return;
        }
        onGuardar?.({ nombre: nombre.trim(), pasos, finDeSemana });
      }}
    >
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      <TextField label="Nombre" required maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} error={errNombre} placeholder="Guardia cada tres días" />
      <fieldset className={q.campo}>
        <legend className={q.legend}>Días, en orden</legend>
        <p className={q.ayuda}>Cada fila es un día. Al terminar, vuelve a empezar por el primero.</p>
        <ol className={q.filas}>
          {pasos.map((p, i) => (
            <li key={i} className={q.fila}>
              <span className={q.numero}>{i + 1}</span>
              <SelectField
                label={`Día ${i + 1}`}
                value={p ?? LIBRE}
                onChange={(e) => {
                  const n = [...pasos];
                  n[i] = e.target.value === LIBRE ? null : e.target.value;
                  setPasos(n);
                }}
                className={q.select}
              >
                <option value={LIBRE}>Libre</option>
                {tipos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.sigla} · {t.nombre}
                  </option>
                ))}
              </SelectField>
              <IconButton label={`Subir el día ${i + 1}`} disabled={i === 0} onClick={() => mover(i, -1)}>
                <ArrowUp aria-hidden="true" />
              </IconButton>
              <IconButton label={`Bajar el día ${i + 1}`} disabled={i === pasos.length - 1} onClick={() => mover(i, 1)}>
                <ArrowDown aria-hidden="true" />
              </IconButton>
              <IconButton label={`Quitar el día ${i + 1}`} disabled={pasos.length === 1} onClick={() => setPasos(pasos.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ol>
        <div>
          <Button size="sm" variant="ghost" icon={<Plus aria-hidden="true" />} onClick={() => setPasos([...pasos, null])} disabled={pasos.length >= 60}>
            Añadir un día
          </Button>
        </div>
      </fieldset>
      <PasosSecuencia pasos={pasos} tipos={tipos} />
      <Switch
        label="Se hace el fin de semana"
        description={
          finDeSemana
            ? 'Sigue igual en sábado y domingo.'
            : 'Lo que le toca en sábado o domingo queda vacante y la secuencia sigue: la diagonal del D12, que no cubre el fin de semana.'
        }
        checked={finDeSemana}
        onCheckedChange={setFinDeSemana}
      />
      {intentado && sinTurnos ? (
        <Banner tone="warning" live>
          Pon al menos un turno: una secuencia de días libres no genera nada.
        </Banner>
      ) : null}
      <div className={s.botones}>
        <Button type="submit" variant="primary" loading={enviando}>
          Guardar la secuencia
        </Button>
      </div>
    </form>
  );
}
