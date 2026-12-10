'use client';

// Añadir un turno a una persona en un día, sin que haya un hueco que cubrir: un módulo de tarde,
// un refuerzo. Entra en borrador; si pasa del máximo del día o incumple una regla relativa, se
// puede hacer igualmente con un motivo, como en la hoja del turno.

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { SelectField, TextArea } from '@/componentes/Field';
import { fechaLarga, fechaLargaMayuscula } from '@/lib/fechas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export interface TipoParaAnadir {
  id: string;
  sigla: string;
  nombre: string;
  /** «15:00–19:00» */
  horario: string;
}

export function AnadirTurno({
  dia,
  tipos,
  personas,
  nodo,
  estamento,
  onHecho,
}: {
  dia: string;
  tipos: TipoParaAnadir[];
  personas: Array<{ id: string; nombre: string }>;
  nodo: string;
  estamento: string;
  onHecho: (mensaje: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [tipo, setTipo] = useState('');
  const [persona, setPersona] = useState('');
  const [regla, setRegla] = useState('');
  const [codigo, setCodigo] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const elegido = tipos.find((t) => t.id === tipo);
  const quien = personas.find((p) => p.id === persona)?.nombre ?? '';
  const sinMotivo = Boolean(regla) && motivo.trim().length < 3;

  function limpiar() {
    setRegla('');
    setCodigo('');
    setMotivo('');
    setError('');
  }

  async function anadir() {
    if (!tipo || !persona || sinMotivo) return;
    setEnviando(true);
    setError('');
    const forzar = Boolean(regla);
    const { error: err } = await clienteNavegador().rpc('asignar_turno', {
      p_nodo: nodo,
      p_estamento: estamento,
      p_tipo_turno: tipo,
      p_fecha: dia,
      p_persona: persona,
      p_forzar: forzar,
      p_motivo: forzar ? motivo.trim() : undefined,
    });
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
    setAbierto(false);
    onHecho(`${elegido?.sigla ?? 'Turno'} del ${fechaLarga(dia)} para ${quien}, en borrador hasta que publiques.`);
  }

  return (
    <>
      <div className={s.acciones}>
        <Button
          size="sm"
          icon={<Plus aria-hidden="true" />}
          onClick={() => {
            setTipo('');
            setPersona('');
            limpiar();
            setAbierto(true);
          }}
        >
          Añadir un turno este día
        </Button>
      </div>
      <Dialog open={abierto} onOpenChange={setAbierto} title="Añadir un turno" description={fechaLargaMayuscula(dia)} kind="sheet">
        <form
          className={s.seccion}
          onSubmit={(e) => {
            e.preventDefault();
            void anadir();
          }}
        >
          {error ? (
            <Banner tone="danger" live>
              {error}
            </Banner>
          ) : null}
          <p className={s.suave}>Para un turno que no está en la cobertura de ese día, como un módulo de tarde. Entra en borrador: el equipo lo ve cuando publiques.</p>
          <SelectField
            label="Turno"
            required
            value={tipo}
            onChange={(e) => {
              setTipo(e.target.value);
              limpiar();
            }}
          >
            <option value="">Elige el turno</option>
            {tipos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.sigla} · {t.nombre} ({t.horario})
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Quién"
            required
            value={persona}
            onChange={(e) => {
              setPersona(e.target.value);
              limpiar();
            }}
          >
            <option value="">Elige a quién</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </SelectField>
          {regla ? (
            <>
              <Banner tone="warning" title={codigo === 'RG003' ? 'Con este, el día pasa de lo previsto' : 'Se incumple una regla relativa'} live>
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
          ) : null}
          <div className={s.acciones}>
            <Button variant="secondary" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={enviando} disabled={!tipo || !persona || sinMotivo}>
              {regla ? 'Añadirlo igualmente' : 'Añadir'}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
