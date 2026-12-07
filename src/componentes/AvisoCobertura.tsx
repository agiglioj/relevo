'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import { useFocoEnError } from '@/lib/foco';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { TextArea } from './Field';
import s from './AvisoCobertura.module.css';

export interface PresenteTurno {
  nombre: string;
  /** Tiene una ausencia aprobada en esas horas: el turno es suyo, pero hay que cambiarlo. */
  porCambiar?: boolean;
}

/** Título de la ventana del aviso. */
export function tituloAvisoCobertura(previstas: number): string {
  return previstas === 0 ? 'Ese día no hay este turno' : 'El turno ya está completo';
}

/**
 * Aviso de persona de más (S12): sale cuando el jefe pone a alguien en un turno que ya tiene la
 * gente que prevé la cobertura, o que ese día no se prevé. Se puede cancelar la asignación, que es
 * lo de serie, o añadirla igualmente con un motivo, que queda en el turno y ve el equipo. Si quien
 * está tiene el turno por cambiar, lo propio es pasárselo.
 */
export function AvisoCobertura({
  persona,
  turno,
  fecha,
  previstas,
  presentes,
  festivo,
  onCancelar,
  onAnadir,
  onPasar,
}: {
  /** A quien se quiere poner: «Carlos Prueba». */
  persona: string;
  /** «día 12 h» */
  turno: string;
  /** «martes 2 de noviembre» */
  fecha: string;
  previstas: number;
  presentes: PresenteTurno[];
  /** Nombre del festivo, si ese día lo es. */
  festivo?: string;
  onCancelar?: () => void;
  onAnadir?: (motivo: string) => void;
  /** Pasarle a la persona el turno de quien lo tiene por cambiar. */
  onPasar?: (de: string) => void;
}) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string>();
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const porCambiar = presentes.find((p) => p.porCambiar);
  const n = presentes.length;

  return (
    <form
      ref={formRef}
      className={s.aviso}
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (motivo.trim().length < 3) {
          setError('Escribe por qué hace falta otra persona.');
          setFallos((x) => x + 1);
          return;
        }
        setError(undefined);
        onAnadir?.(motivo.trim());
      }}
    >
      {previstas === 0 ? (
        <p className={s.texto}>
          El turno de {turno} no está previsto el {fecha}
          {festivo ? ` (festivo: ${festivo})` : ''}.
        </p>
      ) : (
        <>
          <p className={s.texto}>
            Ya hay {n === 1 ? '1 persona' : `${n} personas`} en el turno de {turno} del {fecha}, y lo previsto es {previstas}:
          </p>
          <ul className={s.presentes}>
            {presentes.map((p) => (
              <li key={p.nombre} className={s.presente}>
                <span>{p.nombre}</span>
                {p.porCambiar ? <Badge tone="warning">Por cambiar</Badge> : null}
              </li>
            ))}
          </ul>
        </>
      )}

      {porCambiar && onPasar ? (
        <Banner
          tone="info"
          actions={
            <Button size="sm" variant="primary" icon={<ArrowRightLeft aria-hidden="true" />} onClick={() => onPasar(porCambiar.nombre)}>
              Pasarle el turno de {porCambiar.nombre.split(' ')[0]}
            </Button>
          }
        >
          <p>
            {porCambiar.nombre} tiene una ausencia aprobada ese día. Lo propio es pasarle su turno a {persona} en vez de sumar a otra persona.
          </p>
        </Banner>
      ) : null}

      <TextArea
        label={`Motivo para añadir a ${persona}`}
        rows={2}
        required
        value={motivo}
        onChange={(e) => {
          setMotivo(e.target.value);
          if (error) setError(undefined);
        }}
        error={error}
        hint="Queda en el turno y lo ve el equipo. Sin datos de salud."
        placeholder="Refuerzo por la formación de residentes"
      />
      <div className={s.botones}>
        <Button onClick={onCancelar}>Cancelar la asignación</Button>
        <Button type="submit" variant={porCambiar && onPasar ? 'secondary' : 'primary'}>
          Añadir igualmente
        </Button>
      </div>
    </form>
  );
}
