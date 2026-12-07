'use client';

// Importar la planilla que ya tiene la unidad (S12). Cinco pasos: el archivo, cómo se lee (solo
// la primera vez o si aparece una marca nueva), las personas, la revisión día por día contra lo
// que ya hay en Relevo y la confirmación. Nada se crea hasta el último paso, y lo nuevo entra en
// borrador. Sirve para arrancar y para volver a subir la planilla si la unidad sigue con su Excel:
// lo que ya está en Relevo se compara y no se pisa un cambio aprobado aquí.

import { useId, useMemo, useState, type DragEvent, type ReactNode } from 'react';
import { CalendarPlus, Check, FileUp, Info, LoaderCircle, Lock, TriangleAlert, UserPlus, WandSparkles } from 'lucide-react';
import { Badge, type Tono } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { SegmentedControl, Switch } from './Controls';
import { EtiquetaTurno } from './EtiquetaTurno';
import { SelectField } from './Field';
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from './Tabs';
import { cx } from '@/lib/cx';
import type { FamiliaColor, FranjaPlanilla } from '@/lib/planilla';
import type { ColorTurno } from '@/lib/turnos';
import s from './Importar.module.css';

// ---------- pasos ----------

export const PASOS_IMPORTAR = ['Archivo', 'Cómo se lee', 'Personas', 'Revisión', 'Importar'] as const;

/** Dónde se está: el paso actual lleva aria-current y los anteriores, una marca de hecho. */
export function PasosImportar({ actual }: { actual: number }) {
  return (
    <ol className={s.pasos} aria-label="Pasos para importar la planilla">
      {PASOS_IMPORTAR.map((p, i) => {
        const n = i + 1;
        const hecho = n < actual;
        return (
          <li key={p} className={cx(s.paso, n === actual && s.pasoActual, hecho && s.pasoHecho)} aria-current={n === actual ? 'step' : undefined}>
            <span className={s.pasoNum} aria-hidden="true">
              {hecho ? <Check /> : n}
            </span>
            <span className={s.pasoNombre}>
              {p}
              {hecho ? <span className={s.oculto}> (hecho)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function Pie({ children }: { children: ReactNode }) {
  return <div className={s.pie}>{children}</div>;
}

// ---------- 1. archivo ----------

export function ArchivoPlanilla({
  unidad,
  estado = 'vacio',
  archivo,
  error,
  onElegir,
}: {
  unidad: string;
  estado?: 'vacio' | 'leyendo' | 'error';
  archivo?: string;
  error?: string;
  onElegir?: (f: File) => void;
}) {
  const id = useId();
  const [encima, setEncima] = useState(false);
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setEncima(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onElegir?.(f);
  };
  return (
    <div className={s.bloque}>
      <p className={s.texto}>
        Sube la planilla de turnos de {unidad}. Relevo la lee, te enseña lo que ha entendido día por día y no crea nada hasta que lo confirmes.
      </p>
      {estado === 'error' ? (
        <Banner tone="danger" title="No se pudo leer la planilla" live>
          {error}
        </Banner>
      ) : null}
      <label
        htmlFor={id}
        className={cx(s.zona, encima && s.zonaEncima, estado === 'leyendo' && s.zonaOcupada)}
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={soltar}
      >
        {estado === 'leyendo' ? <LoaderCircle className={s.girando} aria-hidden="true" /> : <FileUp aria-hidden="true" />}
        <span className={s.zonaTitulo}>{estado === 'leyendo' ? `Leyendo «${archivo}»…` : 'Elige el archivo o arrástralo aquí'}</span>
        <span className={s.zonaPista}>Excel (.xlsx) o CSV, hasta 2 MB</span>
        <input
          id={id}
          type="file"
          className={s.oculto}
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          disabled={estado === 'leyendo'}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onElegir?.(f);
          }}
        />
      </label>
      <p role="status" className={s.oculto}>
        {estado === 'leyendo' ? `Leyendo ${archivo}` : ''}
      </p>
      <ul className={s.notas}>
        <li>Desde Google Sheets: Archivo, Descargar, Microsoft Excel (.xlsx).</li>
        <li>El archivo se lee y no se guarda.</li>
      </ul>
    </div>
  );
}

// ---------- 2. cómo se lee ----------

export interface MarcaVista {
  clave: string;
  /** Cómo se ve en la planilla: un nombre de muestra con su marca. */
  muestra: string;
  mayusculas: boolean;
  color: FamiliaColor;
  descripcion: string;
  cuenta: number;
  /** Id del tipo de turno, 'deducir' o 'ninguno'. */
  valor: string;
}

export function ComoSeLee({
  franjas,
  marcas,
  tipos,
  combinadas,
  huecosInicial = true,
  onCambio,
}: {
  franjas: FranjaPlanilla[];
  marcas: MarcaVista[];
  tipos: Array<{ id: string; nombre: string }>;
  combinadas: string[];
  huecosInicial?: boolean;
  /** Cada vez que cambia una marca o la regla de los huecos. */
  onCambio?: (valores: Record<string, string>, huecos: boolean) => void;
}) {
  const [valores, setValoresInterno] = useState(() => Object.fromEntries(marcas.map((m) => [m.clave, m.valor])));
  const [huecos, setHuecosInterno] = useState(huecosInicial);
  const setValores = (f: (v: Record<string, string>) => Record<string, string>) =>
    setValoresInterno((v) => {
      const nuevo = f(v);
      onCambio?.(nuevo, huecos);
      return nuevo;
    });
  const setHuecos = (h: boolean) => {
    setHuecosInterno(h);
    onCambio?.(valores, h);
  };
  const nombreFranja = (e: string) => franjas.find((f) => f.etiqueta === e)?.nombre ?? e;
  const anterior = (e: string) => franjas[Math.max(0, franjas.findIndex((f) => f.etiqueta === e) - 1)]?.nombre ?? '';
  return (
    <div className={s.bloque}>
      <p className={s.texto}>Así entiendo la planilla. Revísalo una vez: las próximas se leen igual, y solo vuelvo a preguntar si aparece una marca nueva.</p>
      <section className={s.grupo} aria-labelledby="como-franjas">
        <h4 id="como-franjas" className={s.grupoTitulo}>
          Franjas del día
        </h4>
        <ul className={s.franjas}>
          {franjas.map((f) => (
            <li key={f.etiqueta} className={s.franja}>
              <span className={s.franjaEtiqueta}>{f.etiqueta}</span>
              <span>
                {f.nombre.charAt(0).toLocaleUpperCase('es-ES') + f.nombre.slice(1)}, de {f.inicio} a {f.fin}
              </span>
            </li>
          ))}
        </ul>
        <p className={s.pista}>Salen de los horarios de los tipos de turno de la unidad.</p>
      </section>
      <section className={s.grupo} aria-labelledby="como-marcas">
        <h4 id="como-marcas" className={s.grupoTitulo}>
          Qué marca cada turno
        </h4>
        <ul className={s.marcas}>
          {marcas.map((m) => (
            <li key={m.clave} className={s.marca}>
              <span className={s.muestraPapel}>
                <span className={cx(s.muestraTexto, s[`tinta-${m.color}`])}>{m.muestra}</span>
              </span>
              <span className={s.marcaTexto}>
                <span>{m.descripcion}</span>
                <span className={s.suave}>{m.cuenta} nombres</span>
              </span>
              <SelectField
                label="Turno"
                aria-label={`Turno de lo escrito ${m.descripcion.toLocaleLowerCase('es-ES')}`}
                className={s.marcaSelect}
                value={valores[m.clave]}
                onChange={(e) => setValores((v) => ({ ...v, [m.clave]: e.target.value }))}
              >
                {tipos.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
                <option value="deducir">Según el hueco que ocupa</option>
                <option value="ninguno">No es un turno</option>
              </SelectField>
            </li>
          ))}
        </ul>
      </section>
      <Switch
        label="Si a un turno le falta una franja, la cubre el primero que sobra en ella"
        description="Así se leen las guardias partidas: los martes, la mañana de la guardia la hace el primero de la fila de la mañana."
        checked={huecos}
        onCheckedChange={setHuecos}
      />
      {combinadas.length ? (
        <p className={s.nota}>
          <Info aria-hidden="true" />
          <span>
            {combinadas.map((e) => `La ${nombreFranja(e)} va en la misma celda que la ${anterior(e)} cuando las dos llevan a las mismas personas.`).join(' ')} Se tiene en cuenta al leer y al sacar la planilla.
          </span>
        </p>
      ) : null}
    </div>
  );
}

// ---------- 3. personas ----------

export interface NombrePlanilla {
  texto: string;
  turnos: number;
  /** Id de la persona elegida, 'fuera' (no es de la unidad) o '' (sin elegir). */
  persona: string;
  /** Cómo se encontró: por el apellido, entre varias con el mismo, o nadie. */
  encontrado: 'apellido' | 'varias' | 'nadie' | 'recordado';
}

const ESTADO_NOMBRE: Record<NombrePlanilla['encontrado'], { texto: string; tono: Tono }> = {
  apellido: { texto: 'Coincide', tono: 'success' },
  recordado: { texto: 'Como la última vez', tono: 'success' },
  varias: { texto: 'Elige', tono: 'warning' },
  nadie: { texto: 'No está en la unidad', tono: 'danger' },
};

export function PersonasPlanilla({
  nombres,
  personas,
  onInvitar,
  onCambio,
}: {
  nombres: NombrePlanilla[];
  personas: Array<{ id: string; nombre: string }>;
  onInvitar?: (texto: string) => void;
  /** Cada vez que se elige una persona para un nombre. */
  onCambio?: (eleccion: Record<string, string>) => void;
}) {
  const [eleccion, setEleccionInterna] = useState(() => Object.fromEntries(nombres.map((n) => [n.texto, n.persona])));
  const setEleccion = (f: (v: Record<string, string>) => Record<string, string>) =>
    setEleccionInterna((v) => {
      const nueva = f(v);
      onCambio?.(nueva);
      return nueva;
    });
  const sinElegir = nombres.filter((n) => !eleccion[n.texto]).length;
  return (
    <div className={s.bloque}>
      <p className={s.texto}>Cada nombre de la planilla con su persona en Relevo. Los que coinciden por el apellido ya están puestos; lo que elijas se recuerda para la próxima vez.</p>
      <ul className={s.nombres}>
        {nombres.map((n) => {
          const est = ESTADO_NOMBRE[n.encontrado];
          return (
            <li key={n.texto} className={s.nombre}>
              <span className={s.nombreTexto}>
                <span className={s.nombrePlanilla}>{n.texto}</span>
                <span className={s.suave}>{n.turnos} turnos</span>
              </span>
              <Badge tone={eleccion[n.texto] === 'fuera' ? 'neutral' : est.tono}>{eleccion[n.texto] === 'fuera' ? 'No se importa' : est.texto}</Badge>
              <SelectField
                label="Persona en Relevo"
                aria-label={`Persona en Relevo para «${n.texto}»`}
                className={s.nombreSelect}
                value={eleccion[n.texto]}
                onChange={(e) => setEleccion((v) => ({ ...v, [n.texto]: e.target.value }))}
              >
                <option value="">Elige…</option>
                {personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
                <option value="fuera">No es de la unidad: no importar sus turnos</option>
              </SelectField>
              {n.encontrado === 'nadie' && !eleccion[n.texto] ? (
                <Button size="sm" variant="ghost" icon={<UserPlus aria-hidden="true" />} onClick={() => onInvitar?.(n.texto)}>
                  Invitar
                </Button>
              ) : (
                <span aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ul>
      <p className={s.pista} aria-live="polite">
        {sinElegir ? `Falta elegir ${sinElegir === 1 ? '1 persona' : `${sinElegir} personas`}.` : 'Todas las personas están elegidas.'}
      </p>
    </div>
  );
}

// ---------- 4. revisión ----------

export interface TurnoImportado {
  sigla: string;
  color: ColorTurno;
  nombre: string;
  /** «Coll» o, si va partido, «Coll 09:00–15:00» y «Sastre 15:00–09:00». */
  tramos: string[];
}

export type AvisoImportado = { tipo: 'deducido' | 'festivo' | 'cobertura' | 'sin_marca' | 'hueco' | 'paginas'; texto: string };

export interface DiaImportado {
  fecha: string;
  /** «lun 7». */
  corto: string;
  /** «lunes 7 de diciembre». */
  largo: string;
  clase: 'laborable' | 'fin_de_semana' | 'festivo';
  festivo?: string;
  estado: 'nuevo' | 'igual' | 'cambia' | 'solo_relevo';
  turnos: TurnoImportado[];
  entran?: string[];
  salen?: string[];
  protegido?: string;
  publicado?: boolean;
  /** A quién se avisa si se cambia un día publicado. */
  afectados?: string[];
  avisos: AvisoImportado[];
  /** El mismo día en otro bloque de mes que no coincide. */
  otraHoja?: { bloque: string; turnos: TurnoImportado[] };
  bloque?: string;
  /** Lo elegido hasta ahora (al volver a la revisión). */
  decision?: 'planilla' | 'relevo';
  hoja?: 'propia' | 'otra';
}

const ESTADO_DIA: Record<DiaImportado['estado'], { texto: string; tono: Tono }> = {
  nuevo: { texto: 'Nuevo', tono: 'accent' },
  igual: { texto: 'Igual que en Relevo', tono: 'neutral' },
  cambia: { texto: 'Cambia', tono: 'warning' },
  solo_relevo: { texto: 'Solo en Relevo', tono: 'neutral' },
};

const ICONO_AVISO: Record<AvisoImportado['tipo'], ReactNode> = {
  deducido: <WandSparkles aria-hidden="true" />,
  festivo: <CalendarPlus aria-hidden="true" />,
  cobertura: <TriangleAlert aria-hidden="true" />,
  sin_marca: <TriangleAlert aria-hidden="true" />,
  hueco: <TriangleAlert aria-hidden="true" />,
  paginas: <TriangleAlert aria-hidden="true" />,
};

const TITULO_AVISO: Record<AvisoImportado['tipo'], string> = {
  deducido: 'Deducido',
  festivo: 'Festivo',
  cobertura: 'Cobertura',
  sin_marca: 'Sin turno',
  hueco: 'Tramo vacío',
  paginas: 'Dos versiones',
};

function ListaTurnos({ turnos, etiqueta }: { turnos: TurnoImportado[]; etiqueta: string }) {
  if (!turnos.length) return <p className={s.suave}>Sin turnos.</p>;
  return (
    <ul className={s.turnos} aria-label={etiqueta}>
      {turnos.map((t, i) => (
        <li key={i} className={s.turno}>
          <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} size="sm" fraccionado={t.tramos.length > 1} />
          <span className={s.turnoQuien}>{t.tramos.join(' · ')}</span>
        </li>
      ))}
    </ul>
  );
}

function FilaDia({
  dia,
  onDecision,
  onHoja,
}: {
  dia: DiaImportado;
  onDecision?: (fecha: string, decision: 'planilla' | 'relevo') => void;
  onHoja?: (fecha: string, hoja: 'propia' | 'otra') => void;
}) {
  const [decision, setDecisionInterna] = useState(dia.decision ?? (dia.protegido ? 'relevo' : 'planilla'));
  const [hoja, setHojaInterna] = useState(dia.hoja ?? 'propia');
  const setDecision = (v: string) => {
    setDecisionInterna(v as 'planilla' | 'relevo');
    onDecision?.(dia.fecha, v as 'planilla' | 'relevo');
  };
  const setHoja = (v: string) => {
    setHojaInterna(v as 'propia' | 'otra');
    onHoja?.(dia.fecha, v as 'propia' | 'otra');
  };
  const est = ESTADO_DIA[dia.estado];
  const turnos = hoja === 'otra' && dia.otraHoja ? dia.otraHoja.turnos : dia.turnos;
  return (
    <li className={cx(s.dia, (dia.avisos.length > 0 || dia.estado === 'cambia') && s.diaAviso)}>
      <div className={s.diaCab}>
        <h4 className={s.diaFecha}>
          <span className={s.diaCorto} aria-hidden="true">
            {dia.corto}
          </span>
          <span className={s.oculto}>{dia.largo}</span>
          {dia.clase !== 'laborable' ? (
            <span className={s.diaClase}>{dia.clase === 'festivo' ? (dia.festivo ? `Festivo: ${dia.festivo}` : 'Festivo') : 'Fin de semana'}</span>
          ) : null}
        </h4>
        <Badge tone={dia.protegido ? 'success' : est.tono} icon={dia.protegido ? <Lock aria-hidden="true" /> : undefined}>
          {dia.protegido ? 'Se queda como está' : est.texto}
        </Badge>
      </div>
      <ListaTurnos turnos={turnos} etiqueta={`Turnos del ${dia.largo}`} />
      {dia.avisos.length ? (
        <ul className={s.avisos}>
          {dia.avisos.map((a, i) => (
            <li key={i} className={cx(s.aviso, a.tipo === 'deducido' || a.tipo === 'festivo' ? s.avisoInfo : s.avisoAtencion)}>
              {ICONO_AVISO[a.tipo]}
              <p>
                <strong className={s.avisoTitulo}>{TITULO_AVISO[a.tipo]}.</strong> {a.texto}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
      {dia.otraHoja ? (
        <div className={s.decision}>
          <SegmentedControl
            label={`Qué versión del ${dia.largo} vale`}
            value={hoja}
            onValueChange={setHoja}
            items={[
              { value: 'propia', label: `Bloque de ${dia.bloque ?? 'su mes'}` },
              { value: 'otra', label: `Bloque de ${dia.otraHoja.bloque}` },
            ]}
          />
        </div>
      ) : null}
      {dia.estado === 'cambia' ? (
        <div className={s.cambio}>
          <dl className={s.diff}>
            {dia.entran?.length ? (
              <div className={s.diffFila}>
                <dt className={s.entra}>La planilla pone</dt>
                <dd>{dia.entran.join('; ')}</dd>
              </div>
            ) : null}
            {dia.salen?.length ? (
              <div className={s.diffFila}>
                <dt className={s.sale}>Relevo tiene</dt>
                <dd>{dia.salen.join('; ')}</dd>
              </div>
            ) : null}
          </dl>
          {dia.protegido ? (
            <p className={s.nota}>
              <Lock aria-hidden="true" />
              <span>Lo que tiene Relevo viene de una {dia.protegido}. Se deja como está salvo que elijas la planilla.</span>
            </p>
          ) : null}
          <SegmentedControl
            label={`Qué hacer con el ${dia.largo}`}
            value={decision}
            onValueChange={setDecision}
            items={[
              { value: 'planilla', label: 'Usar la planilla' },
              { value: 'relevo', label: 'Dejar lo de Relevo' },
            ]}
          />
          {dia.publicado && decision === 'planilla' ? (
            <p className={s.nota}>
              <Info aria-hidden="true" />
              <span>Está publicado: al importar se avisa a {listaNombres(dia.afectados ?? [])}.</span>
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function listaNombres(n: string[]): string {
  if (n.length <= 1) return n[0] ?? 'las personas afectadas';
  return `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`;
}

export function RevisionImportacion({
  meses,
  resumen,
  onDecision,
  onHoja,
}: {
  meses: Array<{ clave: string; nombre: string; dias: DiaImportado[] }>;
  resumen: string;
  onDecision?: (fecha: string, decision: 'planilla' | 'relevo') => void;
  onHoja?: (fecha: string, hoja: 'propia' | 'otra') => void;
}) {
  const [filtro, setFiltro] = useState('avisos');
  const filtrar = useMemo(
    () => (dias: DiaImportado[]) =>
      dias.filter((d) => (filtro === 'todos' ? true : filtro === 'avisos' ? d.avisos.length > 0 || d.estado === 'cambia' : d.estado === 'cambia')),
    [filtro],
  );
  return (
    <div className={s.bloque}>
      <p className={s.texto}>{resumen}</p>
      <SegmentedControl
        label="Qué días ver"
        value={filtro}
        onValueChange={setFiltro}
        items={[
          { value: 'avisos', label: 'Para revisar' },
          { value: 'cambios', label: 'Cambios' },
          { value: 'todos', label: 'Todos' },
        ]}
      />
      <TabsRoot defaultValue={meses[0]?.clave}>
        <TabsList label="Meses de la planilla">
          {meses.map((m) => (
            <TabsTrigger key={m.clave} value={m.clave} count={m.dias.filter((d) => d.avisos.length > 0 || d.estado === 'cambia').length || undefined}>
              {m.nombre}
            </TabsTrigger>
          ))}
        </TabsList>
        {meses.map((m) => {
          const dias = filtrar(m.dias);
          return (
            <TabsContent key={m.clave} value={m.clave}>
              {dias.length ? (
                <ul className={s.dias}>
                  {dias.map((d) => (
                    <FilaDia key={d.fecha} dia={d} onDecision={onDecision} onHoja={onHoja} />
                  ))}
                </ul>
              ) : (
                <p className={s.vacio}>
                  <Check aria-hidden="true" /> Nada que revisar en {m.nombre.toLocaleLowerCase('es-ES')}.
                </p>
              )}
            </TabsContent>
          );
        })}
      </TabsRoot>
    </div>
  );
}

// ---------- 5. importar ----------

export function ResumenImportacion({
  lineas,
  desde,
  hasta,
  importando = false,
  onImportar,
  onVolver,
}: {
  lineas: string[];
  desde: string;
  hasta: string;
  importando?: boolean;
  onImportar?: () => void;
  onVolver?: () => void;
}) {
  return (
    <div className={s.bloque}>
      <p className={s.texto}>
        Del {desde} al {hasta}:
      </p>
      <ul className={s.resumen}>
        {lineas.map((l, i) => (
          <li key={i}>
            <Check aria-hidden="true" className={s.resumenIcono} />
            <span>{l}</span>
          </li>
        ))}
      </ul>
      <Banner tone="info" title="Nada se publica todavía">
        Lo nuevo entra como borrador y el equipo no lo ve hasta que publiques el cuadrante. Si cambia un día ya publicado, se avisa a quien le toca.
      </Banner>
      <Pie>
        <Button onClick={onVolver} disabled={importando}>
          Volver a la revisión
        </Button>
        <Button variant="primary" loading={importando} onClick={onImportar}>
          Importar
        </Button>
      </Pie>
    </div>
  );
}

export { Pie as PieImportar };
