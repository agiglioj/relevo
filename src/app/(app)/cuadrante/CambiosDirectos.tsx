'use client';

// Cambiar un turno desde la lista de un día (S14): la misma hoja que se abre tocando el turno en el
// calendario, pero más cómoda en el móvil, donde el calendario se desplaza a los lados.

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Badge } from '@/componentes/Badge';
import { EtiquetaTurno } from '@/componentes/EtiquetaTurno';
import { TextField } from '@/componentes/Field';
import { AnadirTurno, type TipoParaAnadir } from './AnadirTurno';
import type { TurnoCambio } from './HojaTurno';
import s from '../app.module.css';

export function CambiosDirectos({
  turnos,
  personas,
  diaInicial,
  desde,
  hasta,
  tipos,
  nodo,
  estamento,
  onAbrir,
  onHecho,
}: {
  turnos: TurnoCambio[];
  personas: Array<{ id: string; nombre: string }>;
  diaInicial: string;
  desde: string;
  hasta: string;
  tipos: TipoParaAnadir[];
  nodo: string;
  estamento: string;
  onAbrir: (t: TurnoCambio) => void;
  onHecho: (mensaje: string) => void;
}) {
  const [dia, setDia] = useState(diaInicial);
  const nombre = (id: string | null) => (id ? (personas.find((p) => p.id === id)?.nombre ?? 'Alguien') : 'Sin cubrir');
  const delDia = turnos.filter((t) => t.fecha === dia);

  return (
    <section className={s.seccion} aria-labelledby="cambios-directos">
      <h2 id="cambios-directos" className={s.tituloSeccion}>
        Cambiar un turno
      </h2>
      <p className={s.suave}>
        Toca un turno en el calendario o búscalo aquí por día: das un turno a otra persona, lo permutas, lo repartes por tramos, lo cambias de día, lo liberas o lo
        quitas. Quien cambia recibe el aviso. También puedes añadir un turno que no está en la cobertura del día, como un módulo de tarde.
      </p>
      <TextField label="Día" type="date" min={desde} max={hasta} value={dia} onChange={(e) => setDia(e.target.value)} />
      {delDia.length ? (
        <ul className={s.lista}>
          {delDia.map((t) => (
            <li key={t.puesto}>
              <button type="button" className={`${s.tarjeta} ${s.tarjetaBoton}`} onClick={() => onAbrir(t)} aria-label={`Abrir ${t.nombre}: ${t.tramos.map((tr) => nombre(tr.personaId)).join(' y ')}`}>
                <span className={s.acciones}>
                  <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} />
                  <strong>{t.nombre}</strong>
                  {t.partido ? <Badge tone="neutral">Por tramos</Badge> : null}
                  {t.tramos.some((tr) => tr.estado === 'borrador') ? <Badge tone="neutral">Borrador</Badge> : null}
                </span>
                <span className={s.tramosDia}>
                  {t.tramos.map((tr) => (
                    <span key={tr.id}>
                      <span className="num">
                        {tr.inicio}–{tr.fin}
                        {tr.diaSiguiente ? ' (+1)' : ''}
                      </span>{' '}
                      {nombre(tr.personaId)}
                    </span>
                  ))}
                </span>
                <ChevronRight className={s.chevron} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.suave}>No hay turnos ese día.</p>
      )}
      <AnadirTurno key={dia} dia={dia} tipos={tipos} personas={personas} nodo={nodo} estamento={estamento} onHecho={onHecho} />
    </section>
  );
}
