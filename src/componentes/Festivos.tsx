'use client';

import { useId, useState, type FormEvent } from 'react';
import { CalendarPlus, Check, ChevronRight } from 'lucide-react';
import { diasDesdePascua, domingoDePascua, sumarDias } from '@/lib/fechas';
import { useFocoEnError } from '@/lib/foco';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { SegmentedControl, Switch } from './Controls';
import { Dialog } from './Dialog';
import { TextField } from './Field';
import s from './Festivos.module.css';

export type AmbitoFestivo = 'nacional' | 'regional' | 'local';
export type EstadoFestivo = 'propuesto' | 'confirmado' | 'descartado';

export interface FestivoVista {
  id: string;
  /** AAAA-MM-DD: el día en el año que se mira (si se repite, el de ese año). */
  fecha: string;
  /** «lunes 1 de marzo» */
  etiqueta: string;
  nombre: string;
  /** Vacío: lo pone el propio centro o la unidad, como el 24 y el 31 de diciembre. */
  ambito: AmbitoFestivo | null;
  origen: 'calendario_publico' | 'manual';
  estado: EstadoFestivo;
  /** Cae en sábado o domingo. */
  finDeSemana?: boolean;
  /** Se repite solo los años siguientes. */
  cadaAnio?: boolean;
  /** Si se repite con la Semana Santa: días desde el domingo de Pascua (Jueves Santo -3). */
  pascua?: number | null;
  /** En los que se repiten: el año desde el que lo hacen. */
  desde?: number;
  /** Lo trajo el calendario público, aunque ahora se repita y sea manual: no se quita, se marca que no se aplica. */
  delCalendario?: boolean;
}

/** Lo que se guarda al añadir o cambiar un festivo. Sin id, es nuevo. */
export interface FestivoGuardado {
  id?: string;
  /** Solo en los manuales: los del calendario no cambian de día. Si se repite, la del año desde el que lo hace. */
  fecha?: string;
  /** Solo en los manuales. */
  nombre?: string;
  ambito: AmbitoFestivo | null;
  cadaAnio: boolean;
  /** Si se repite con la Semana Santa, los días desde el domingo de Pascua; si no, null. */
  pascua: number | null;
  /** Solo en los que trajo el calendario. */
  estado?: EstadoFestivo;
}

/** Devuelve un mensaje si no se pudo; la hoja sigue abierta y lo muestra. */
type Accion<T> = (v: T) => Promise<string | undefined | void> | string | undefined | void;

const MESES_FESTIVO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Los días de Semana Santa que son festivo en algún sitio de España: con ellos, se propone repetir con la Pascua. */
const PASCUALES = [-3, -2, 1, 50, 60];

/** «el Jueves Santo», «el Lunes de Pascua» o «9 días después del domingo de Pascua». */
function textoPascua(dias: number): string {
  const nombres: Record<number, string> = {
    [-7]: 'el Domingo de Ramos',
    [-3]: 'el Jueves Santo',
    [-2]: 'el Viernes Santo',
    0: 'el domingo de Pascua',
    1: 'el Lunes de Pascua',
    50: 'el lunes de Pentecostés',
    60: 'el jueves de Corpus',
  };
  return nombres[dias] ?? `${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'día' : 'días'} ${dias < 0 ? 'antes' : 'después'} del domingo de Pascua`;
}

const NOMBRE_ESTADO: Record<EstadoFestivo, { texto: string; tono: 'warning' | 'success' | 'neutral' }> = {
  propuesto: { texto: 'Sin revisar', tono: 'warning' },
  confirmado: { texto: 'Confirmado', tono: 'success' },
  descartado: { texto: 'No se aplica', tono: 'neutral' },
};

/**
 * Festivos de un año para un lugar (S17). Los nacionales y los de la comunidad llegan solos del
 * calendario público y ya cuentan; quien define la cobertura abre cualquiera para decir de qué
 * ámbito es, si se repite cada año en su fecha y si se aplica, y añade los locales y los del centro.
 */
export function FestivosAnio({
  anio,
  lugar,
  region,
  festivos,
  puedeRevisar = true,
  fuente,
  onConfirmarTodos,
  onGuardar,
  onQuitar,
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
  onGuardar?: Accion<FestivoGuardado>;
  /** Solo los que añadió una persona; los del calendario se marcan como que no se aplican. */
  onQuitar?: Accion<string>;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState<FestivoVista | 'nuevo' | null>(null);
  const sinRevisar = festivos.filter((f) => f.estado === 'propuesto').length;
  const nombreAmbito = (a: AmbitoFestivo | null) => (a === 'nacional' ? 'Nacional' : a === 'regional' ? region || 'Regional' : a === 'local' ? 'Local' : 'Del centro');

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
          <p>Llegaron del calendario público y ya cuentan. Compáralos con el calendario oficial; si alguno no se aplica aquí, ábrelo y márcalo.</p>
        </Banner>
      ) : null}

      <ul className={s.lista}>
        {festivos.map((f) => {
          const estado = NOMBRE_ESTADO[f.estado];
          const contenido = (
            <>
              <span className={s.fecha}>
                <span className={s.dia}>{f.etiqueta}</span>
                {f.finDeSemana ? <span className={s.nota}>fin de semana</span> : null}
              </span>
              <span className={s.nombre}>{f.nombre}</span>
              <span className={s.insignias}>
                <Badge tone={f.ambito === 'local' || !f.ambito ? 'accent' : 'neutral'}>{nombreAmbito(f.ambito)}</Badge>
                {f.cadaAnio ? <Badge tone="neutral">Cada año</Badge> : null}
                <Badge tone={estado.tono}>{estado.texto}</Badge>
              </span>
            </>
          );
          return (
            <li key={f.id} className={f.estado === 'descartado' ? `${s.item} ${s.descartado}` : s.item}>
              {puedeRevisar ? (
                <button type="button" className={`${s.fila} ${s.abrible}`} onClick={() => setAbierto(f)} aria-label={`Abrir ${f.nombre}, ${f.etiqueta}`}>
                  {contenido}
                  <ChevronRight className={s.chevron} aria-hidden="true" />
                </button>
              ) : (
                <div className={s.fila}>{contenido}</div>
              )}
            </li>
          );
        })}
      </ul>

      {puedeRevisar ? (
        <div>
          <Button icon={<CalendarPlus aria-hidden="true" />} onClick={() => setAbierto('nuevo')}>
            Añadir un festivo
          </Button>
        </div>
      ) : null}

      <p className={s.fuente}>
        Los nacionales y los de {region || 'la región'} vienen de {fuente}. Los locales de cada municipio y los que se da el propio centro no vienen:
        se añaden aquí. Cualquiera se abre para decir de qué ámbito es y si se repite cada año en su fecha.
      </p>

      <Dialog
        open={abierto != null}
        onOpenChange={(v) => !v && setAbierto(null)}
        title={abierto === 'nuevo' ? 'Añadir un festivo' : (abierto?.nombre ?? 'Festivo')}
        description={abierto && abierto !== 'nuevo' ? abierto.etiqueta : undefined}
        kind="sheet"
      >
        {abierto ? (
          <FormFestivo
            key={abierto === 'nuevo' ? 'nuevo' : abierto.id}
            anio={anio}
            festivo={abierto === 'nuevo' ? null : abierto}
            otros={festivos.filter((f) => abierto === 'nuevo' || f.id !== abierto.id)}
            nombreAmbito={nombreAmbito}
            onGuardar={async (v) => {
              const error = await onGuardar?.(v);
              if (!error) setAbierto(null);
              return error;
            }}
            onQuitar={
              abierto !== 'nuevo' && abierto.origen === 'manual' && !abierto.delCalendario && onQuitar
                ? async () => {
                    const error = await onQuitar(abierto.id);
                    if (!error) setAbierto(null);
                    return error;
                  }
                : undefined
            }
          />
        ) : null}
      </Dialog>
    </section>
  );
}

/**
 * Un festivo abierto, o uno nuevo. Los manuales cambian de nombre y de día; los del calendario,
 * no. Todos dicen su ámbito y si se repiten cada año en su fecha; los del calendario, además, si
 * se aplican aquí.
 */
export function FormFestivo({
  anio,
  festivo,
  otros,
  nombreAmbito,
  onGuardar,
  onQuitar,
}: {
  anio: number;
  /** null: uno nuevo. */
  festivo: FestivoVista | null;
  /** Los demás festivos del año, para no repetir un día. */
  otros: FestivoVista[];
  nombreAmbito: (a: AmbitoFestivo | null) => string;
  onGuardar: (v: FestivoGuardado) => Promise<string | undefined | void>;
  onQuitar?: () => Promise<string | undefined | void>;
}) {
  const editable = !festivo || festivo.origen === 'manual';
  const publico = festivo?.origen === 'calendario_publico';
  const [fecha, setFecha] = useState(festivo?.fecha ?? '');
  const [nombre, setNombre] = useState(festivo?.nombre ?? '');
  const [ambito, setAmbito] = useState<string>(festivo ? (festivo.ambito ?? 'centro') : 'local');
  const [cadaAnio, setCadaAnio] = useState(festivo?.cadaAnio ?? false);
  const [comoRepite, setComoRepite] = useState<string>(() => {
    if (festivo?.pascua != null) return 'pascua';
    return festivo && !festivo.cadaAnio && PASCUALES.includes(diasDesdePascua(festivo.fecha)) ? 'pascua' : 'fecha';
  });
  const [aplica, setAplica] = useState(festivo?.estado === 'descartado' ? 'no' : 'si');
  const [errores, setErrores] = useState<{ fecha?: string; nombre?: string }>({});
  const [errorServidor, setErrorServidor] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const ambitos: AmbitoFestivo[] = ['nacional', 'regional', 'local'];
  // Uno que se repite y se mira en un año posterior se guarda en el año desde el que se repite.
  const desde = festivo?.cadaAnio && festivo.desde && festivo.desde < anio ? festivo.desde : null;
  // Lo que dista de la Pascua de su año: si es poco, puede repetirse con la Semana Santa.
  const diaVisto = editable ? fecha : (festivo?.fecha ?? '');
  const dias = /^\d{4}-\d{2}-\d{2}$/.test(diaVisto) ? diasDesdePascua(diaVisto) : null;
  const puedePascua = dias != null && Math.abs(dias) <= 63;
  const conPascua = cadaAnio && puedePascua && comoRepite === 'pascua';

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const nuevos: typeof errores = {};
    if (editable) {
      if (!fecha.startsWith(`${anio}-`)) nuevos.fecha = `Elige un día de ${anio}.`;
      else {
        const ya = otros.find((o) => o.fecha === fecha);
        if (ya) nuevos.fecha = `Ese día ya es festivo: ${ya.nombre}.`;
      }
      if (nombre.trim().length < 2) nuevos.nombre = 'Escribe el nombre del festivo.';
    }
    setErrores(nuevos);
    if (Object.keys(nuevos).length) {
      setFallos((n) => n + 1);
      return;
    }
    const v: FestivoGuardado = {
      id: festivo?.id,
      ambito: ambitos.includes(ambito as AmbitoFestivo) ? (ambito as AmbitoFestivo) : null,
      cadaAnio,
      pascua: conPascua ? dias : null,
    };
    if (editable) {
      v.nombre = nombre.trim();
      v.fecha = desde ? (conPascua && dias != null ? sumarDias(domingoDePascua(desde), dias) : `${desde}${fecha.slice(4)}`) : fecha;
    }
    if (festivo?.delCalendario) v.estado = aplica === 'no' ? 'descartado' : 'confirmado';
    setEnviando(true);
    setErrorServidor('');
    const error = await onGuardar(v);
    setEnviando(false);
    if (error) setErrorServidor(error);
  }

  return (
    <form ref={formRef} className={s.form} noValidate onSubmit={enviar} aria-label={festivo ? `Festivo ${festivo.nombre}` : 'Festivo nuevo'}>
      {errorServidor ? (
        <Banner tone="danger" live>
          {errorServidor}
        </Banner>
      ) : null}
      {editable ? (
        <>
          <TextField
            label="Nombre"
            required
            maxLength={80}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            error={errores.nombre}
            placeholder="San Sebastián"
          />
          <TextField
            label="Día"
            type="date"
            required
            min={`${anio}-01-01`}
            max={`${anio}-12-31`}
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            error={errores.fecha}
            hint={desde ? `Se repite desde ${desde}: cambiar el día lo cambia también allí.` : undefined}
          />
        </>
      ) : (
        <p className={s.info}>Viene del calendario público: su nombre y su día no se cambian.</p>
      )}
      <div className={s.campo}>
        <p className={s.etiqueta} aria-hidden="true">
          Ámbito
        </p>
        <SegmentedControl
          label="Ámbito"
          className={s.segmentado}
          items={[
            { value: 'nacional', label: nombreAmbito('nacional') },
            { value: 'regional', label: nombreAmbito('regional') },
            { value: 'local', label: nombreAmbito('local') },
            { value: 'centro', label: nombreAmbito(null) },
          ]}
          value={ambito}
          onValueChange={setAmbito}
        />
      </div>
      <Switch
        label="Se repite cada año"
        description={
          publico && cadaAnio
            ? 'Vuelve solo los años siguientes, y el calendario público deja de traerlo.'
            : desde && !cadaAnio
              ? `Si deja de repetirse, solo vale en ${desde}.`
              : cadaAnio
                ? 'Vuelve solo los años siguientes, sin añadirlo otra vez.'
                : 'Solo vale este año.'
        }
        checked={cadaAnio}
        onCheckedChange={setCadaAnio}
      />
      {cadaAnio && puedePascua && dias != null ? (
        <div className={s.campo}>
          <p className={s.etiqueta} aria-hidden="true">
            Cómo se repite
          </p>
          <SegmentedControl
            label="Cómo se repite"
            items={[
              { value: 'fecha', label: 'En la misma fecha' },
              { value: 'pascua', label: 'Con la Semana Santa' },
            ]}
            value={comoRepite}
            onValueChange={setComoRepite}
          />
          <p className={s.nota}>
            {conPascua
              ? `Cae cada año ${textoPascua(dias)}, aunque cambie la fecha.`
              : `Cae cada año el ${Number(diaVisto.slice(8))} de ${MESES_FESTIVO[Number(diaVisto.slice(5, 7)) - 1]}, sea el día de la semana que sea.`}
          </p>
        </div>
      ) : null}
      {festivo?.delCalendario ? (
        <div className={s.campo}>
          <p className={s.etiqueta} aria-hidden="true">
            ¿Se aplica aquí?
          </p>
          <SegmentedControl
            label="¿Se aplica aquí?"
            items={[
              { value: 'si', label: 'Sí, se aplica' },
              { value: 'no', label: 'No se aplica' },
            ]}
            value={aplica}
            onValueChange={setAplica}
          />
          {festivo.estado === 'propuesto' ? <p className={s.nota}>Está sin revisar: al guardar queda revisado con tu nombre.</p> : null}
        </div>
      ) : null}
      <div className={s.botones}>
        {onQuitar ? (
          <Button
            variant="danger"
            disabled={enviando}
            onClick={async () => {
              setEnviando(true);
              setErrorServidor('');
              const error = await onQuitar();
              setEnviando(false);
              if (error) setErrorServidor(error);
            }}
          >
            Quitar
          </Button>
        ) : null}
        <Button type="submit" variant="primary" loading={enviando}>
          {festivo ? 'Guardar' : 'Añadir'}
        </Button>
      </div>
    </form>
  );
}
