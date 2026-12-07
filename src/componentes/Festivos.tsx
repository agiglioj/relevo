'use client';

import { useId, useState, type FormEvent } from 'react';
import { CalendarPlus, Check, Repeat, Undo2, X } from 'lucide-react';
import { useFocoEnError } from '@/lib/foco';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { SegmentedControl, Switch } from './Controls';
import { TextField } from './Field';
import s from './Festivos.module.css';

export type AmbitoFestivo = 'nacional' | 'regional' | 'local';
export type EstadoFestivo = 'propuesto' | 'confirmado' | 'descartado';

export interface FestivoVista {
  id: string;
  /** AAAA-MM-DD */
  fecha: string;
  /** «lunes 1 de marzo» */
  etiqueta: string;
  nombre: string;
  /** Vacío en los que se pone el propio centro o la unidad, como el 24 y el 31 de diciembre. */
  ambito: AmbitoFestivo | null;
  origen: 'calendario_publico' | 'manual';
  estado: EstadoFestivo;
  /** Cae en sábado o domingo. */
  finDeSemana?: boolean;
  /** Se repite solo los años siguientes; solo los que añade una persona. */
  cadaAnio?: boolean;
}

const NOMBRE_ESTADO: Record<EstadoFestivo, { texto: string; tono: 'warning' | 'success' | 'neutral' }> = {
  propuesto: { texto: 'Sin revisar', tono: 'warning' },
  confirmado: { texto: 'Confirmado', tono: 'success' },
  descartado: { texto: 'No se aplica', tono: 'neutral' },
};

/**
 * Festivos de un año para un lugar (S17). Los nacionales y los de la comunidad llegan solos del
 * calendario público y ya cuentan; quien define la cobertura los revisa y añade los locales, que
 * ningún calendario general trae.
 */
export function FestivosAnio({
  anio,
  lugar,
  region,
  festivos,
  puedeRevisar = true,
  fuente,
  onConfirmarTodos,
  onCambiarEstado,
  onAnadir,
  onQuitar,
  onCadaAnio,
}: {
  anio: number;
  /** «Palma, Illes Balears (España)» */
  lugar: string;
  /** Nombre de la comunidad o región, para la insignia de los regionales. */
  region: string;
  festivos: FestivoVista[];
  puedeRevisar?: boolean;
  /** «date-holidays (CC BY-SA 4.0)» */
  fuente: string;
  onConfirmarTodos?: () => void;
  onCambiarEstado?: (id: string, estado: EstadoFestivo) => void;
  onAnadir?: (f: { fecha: string; nombre: string; cadaAnio: boolean; ambito: 'local' | null }) => void;
  onQuitar?: (id: string) => void;
  /** Solo en los que añadió una persona: que se repita cada año o que valga solo ese año. */
  onCadaAnio?: (id: string, cadaAnio: boolean) => void;
}) {
  const id = useId();
  const sinRevisar = festivos.filter((f) => f.estado === 'propuesto').length;
  const nombreAmbito: Record<AmbitoFestivo, string> = { nacional: 'Nacional', regional: region, local: 'Local' };

  return (
    <section className={s.festivos} aria-labelledby={id}>
      <div className={s.cabecera}>
        <h3 id={id} className={s.titulo}>
          Festivos de {anio}
        </h3>
        <p className={s.subtitulo}>{lugar}. Valen para todas las unidades de este lugar.</p>
      </div>

      {sinRevisar > 0 && puedeRevisar ? (
        <Banner
          tone="warning"
          title={sinRevisar === 1 ? '1 festivo sin revisar' : `${sinRevisar} festivos sin revisar`}
          actions={
            <Button size="sm" variant="primary" icon={<Check aria-hidden="true" />} onClick={onConfirmarTodos}>
              {sinRevisar === 1 ? 'Confirmarlo' : `Confirmar los ${sinRevisar}`}
            </Button>
          }
        >
          <p>Llegaron del calendario público y ya cuentan. Compáralos con el calendario oficial: si alguno no se aplica aquí, márcalo.</p>
        </Banner>
      ) : null}

      <ul className={s.lista}>
        {festivos.map((f) => {
          const estado = NOMBRE_ESTADO[f.estado];
          return (
            <li key={f.id} className={f.estado === 'descartado' ? `${s.fila} ${s.descartado}` : s.fila}>
              <span className={s.fecha}>
                <span className={s.dia}>{f.etiqueta}</span>
                {f.finDeSemana ? <span className={s.nota}>fin de semana</span> : null}
              </span>
              <span className={s.nombre}>{f.nombre}</span>
              <span className={s.insignias}>
                {f.ambito ? <Badge tone={f.ambito === 'local' ? 'accent' : 'neutral'}>{nombreAmbito[f.ambito]}</Badge> : null}
                {f.cadaAnio ? <Badge tone="neutral">Cada año</Badge> : null}
                <Badge tone={estado.tono}>{estado.texto}</Badge>
              </span>
              {puedeRevisar ? (
                <span className={s.acciones}>
                  {f.estado === 'propuesto' ? (
                    <Button size="sm" variant="ghost" icon={<Check aria-hidden="true" />} onClick={() => onCambiarEstado?.(f.id, 'confirmado')} aria-label={`Confirmar ${f.nombre}, ${f.etiqueta}`}>
                      Confirmar
                    </Button>
                  ) : null}
                  {f.origen === 'calendario_publico' && f.estado !== 'descartado' ? (
                    <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={() => onCambiarEstado?.(f.id, 'descartado')} aria-label={`${f.nombre}, ${f.etiqueta}: no se aplica`}>
                      No se aplica
                    </Button>
                  ) : null}
                  {f.estado === 'descartado' ? (
                    <Button size="sm" variant="ghost" icon={<Undo2 aria-hidden="true" />} onClick={() => onCambiarEstado?.(f.id, 'confirmado')} aria-label={`Volver a aplicar ${f.nombre}, ${f.etiqueta}`}>
                      Volver a aplicar
                    </Button>
                  ) : null}
                  {f.origen === 'manual' && onCadaAnio ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Repeat aria-hidden="true" />}
                      onClick={() => onCadaAnio(f.id, !f.cadaAnio)}
                      aria-label={f.cadaAnio ? `${f.nombre}: que no se repita` : `${f.nombre}: que se repita cada año`}
                    >
                      {f.cadaAnio ? 'No repetir' : 'Repetir cada año'}
                    </Button>
                  ) : null}
                  {f.origen === 'manual' ? (
                    <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={() => onQuitar?.(f.id)} aria-label={`Quitar ${f.nombre}, ${f.etiqueta}`}>
                      Quitar
                    </Button>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>

      {puedeRevisar ? <FormFestivoLocal anio={anio} onAnadir={onAnadir} /> : null}

      <p className={s.fuente}>
        Los nacionales y los de {region} vienen de {fuente}. Los locales de cada municipio y los que se da el propio centro no vienen: se
        añaden aquí, y los de fecha fija pueden repetirse solos cada año.
      </p>
    </section>
  );
}

function FormFestivoLocal({ anio, onAnadir }: { anio: number; onAnadir?: (f: { fecha: string; nombre: string; cadaAnio: boolean; ambito: 'local' | null }) => void }) {
  const [fecha, setFecha] = useState('');
  const [nombre, setNombre] = useState('');
  const [cadaAnio, setCadaAnio] = useState(false);
  const [ambito, setAmbito] = useState<'local' | 'centro'>('local');
  const [errores, setErrores] = useState<{ fecha?: string; nombre?: string }>({});
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);

  return (
    <form
      ref={formRef}
      className={s.anadir}
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        const nuevos: typeof errores = {};
        if (!fecha.startsWith(`${anio}-`)) nuevos.fecha = `Elige un día de ${anio}.`;
        if (nombre.trim().length < 2) nuevos.nombre = 'Escribe el nombre del festivo.';
        setErrores(nuevos);
        if (Object.keys(nuevos).length) {
          setFallos((n) => n + 1);
          return;
        }
        onAnadir?.({ fecha, nombre: nombre.trim(), cadaAnio, ambito: ambito === 'local' ? 'local' : null });
        setFecha('');
        setNombre('');
        setCadaAnio(false);
      }}
    >
      <p className={s.anadirTitulo}>Añadir un festivo</p>
      <div className={s.anadirCampos}>
        <TextField
          label="Día"
          type="date"
          required
          min={`${anio}-01-01`}
          max={`${anio}-12-31`}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          error={errores.fecha}
        />
        <TextField
          label="Nombre"
          required
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          error={errores.nombre}
          placeholder="San Sebastián"
        />
        <Button type="submit" icon={<CalendarPlus aria-hidden="true" />} className={s.anadirBoton}>
          Añadir
        </Button>
      </div>
      <SegmentedControl
        label="De quién es el festivo"
        items={[
          { value: 'local', label: 'Del municipio' },
          { value: 'centro', label: 'Del centro' },
        ]}
        value={ambito}
        onValueChange={(v) => setAmbito(v as 'local' | 'centro')}
      />
      <Switch
        label="Se repite cada año"
        description={cadaAnio ? 'Vuelve solo el mismo día los años siguientes.' : undefined}
        checked={cadaAnio}
        onCheckedChange={setCadaAnio}
      />
    </form>
  );
}
