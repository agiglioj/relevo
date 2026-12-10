'use client';

// Guardar lo que pide cada uno para el mes y su reducción de jornada; quien gestiona lo cambia
// también por otra persona del equipo.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { cadaMes, FormPeticion, FormReduccion, TablaPeticiones, textoPeticion, todoElAnio, type FilaPeticionEquipo, type Peticion, type ReduccionVista } from '@/componentes/Guardias';
import { primerDia, ultimoDia } from '@/lib/fechas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

interface Comun {
  entidad: string;
  nodo: string;
  estamento: string;
  anio: number;
  mes: number;
  /** «enero» */
  nombreMes: string;
  /** El primer mes de lo anual: el primero del año que no ha empezado (o el que se mira). */
  desdeAnual: number;
}

function useGuardado(c: Comun) {
  const router = useRouter();
  const sb = clienteNavegador();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  async function peticion(personaId: string, v: Peticion & { anual: boolean }): Promise<boolean> {
    setEnviando(true);
    setError('');
    const fila = (periodo: number) => ({
      entidad_id: c.entidad,
      persona_id: personaId,
      nodo_id: c.nodo,
      estamento_id: c.estamento,
      ejercicio: c.anio,
      periodo,
      guardias_min: v.min,
      guardias_max: v.max,
    });
    const conflicto = { onConflict: 'persona_id,nodo_id,estamento_id,ejercicio,periodo' };
    let { error: err } = await sb.from('peticiones').upsert([{ ...fila(c.mes), nota: v.nota || null }], conflicto);
    // Anual: el mínimo y el máximo pasan a cada mes de lo que queda del año; la nota de cada mes no se toca.
    if (!err && v.anual) {
      const otros = Array.from({ length: 13 - c.desdeAnual }, (_, i) => c.desdeAnual + i).filter((m) => m !== c.mes);
      if (otros.length) ({ error: err } = await sb.from('peticiones').upsert(otros.map(fila), conflicto));
    }
    setEnviando(false);
    if (err) {
      setError(err.message);
      return false;
    }
    router.refresh();
    return true;
  }

  async function reduccion(personaId: string, v: { porcentaje: number; anual: boolean }): Promise<boolean> {
    setEnviando(true);
    setError('');
    const { error: err } = await sb.rpc('definir_reduccion', {
      p_persona: personaId,
      p_porcentaje: v.porcentaje,
      p_desde: primerDia(c.anio, v.anual ? c.desdeAnual : c.mes),
      p_hasta: v.anual ? `${c.anio}-12-31` : ultimoDia(c.anio, c.mes),
    });
    setEnviando(false);
    if (err) {
      setError(err.message);
      return false;
    }
    router.refresh();
    return true;
  }

  return { enviando, error, setError, peticion, reduccion };
}

/** «de 4 a 5 guardias» o «ninguna guardia». */
function cuantas(v: Pick<Peticion, 'min' | 'max'>): string {
  return v.max === 0 ? 'ninguna guardia' : `${textoPeticion(v)} ${v.max === 1 ? 'guardia' : 'guardias'}`;
}

function textoGuardado(v: Peticion & { anual: boolean }, c: Comun): string {
  return `Guardado: ${cuantas(v)} ${v.anual ? cadaMes(c.anio, c.desdeAnual) : `en ${c.nombreMes}`}.`;
}

function textoReduccion(v: { porcentaje: number; anual: boolean }, c: Comun): string {
  const cuando = v.anual ? todoElAnio(c.anio, c.desdeAnual) : `en ${c.nombreMes}`;
  return v.porcentaje ? `Guardado: reducción del ${String(v.porcentaje).replace('.', ',')} % ${cuando}.` : `Guardado: sin reducción ${cuando}.`;
}

/** Lo que pide quien mira para el mes, y su reducción de jornada. */
export function LoMio(
  p: Comun & {
    persona: string;
    peticion: Peticion | null;
    /** Pide lo mismo cada mes de lo que queda del año. */
    peticionAnual: boolean;
    reducciones: ReduccionVista[];
    /** El porcentaje del mes que se ve, para empezar el formulario. */
    porcentajeMes: number;
    /** Su reducción del mes que se ve va hasta diciembre (o no tiene ninguna). */
    reduccionAnual: boolean;
    /** «lun 4, mar 5 y lun 11» de los días ya aprobados, y los que esperan. */
    dias: { aprobados: string; pendientes: string };
  },
) {
  const g = useGuardado(p);
  const [hecho, setHecho] = useState('');
  const [hechoReduccion, setHechoReduccion] = useState('');
  const [cambiarReduccion, setCambiarReduccion] = useState(false);
  return (
    <>
      <section className={s.seccion} aria-labelledby="mi-peticion">
        <h2 id="mi-peticion" className={s.tituloSeccion}>
          Lo que pides para {p.nombreMes}
        </h2>
        <p className={s.suave}>
          {p.peticion
            ? `Ahora: ${cuantas(p.peticion)} ${p.peticionAnual ? cadaMes(p.anio, p.desdeAnual) : `en ${p.nombreMes}`}. La propuesta del mes te pone entre tu mínimo y tu máximo.`
            : `Todavía no has pedido nada para ${p.nombreMes}: sin petición, la propuesta del mes no te pone guardias.`}
        </p>
        {hecho ? (
          <Banner tone="success" live>
            {hecho}
          </Banner>
        ) : null}
        <div className={s.tarjeta}>
          <FormPeticion
            key={`${p.anio}-${p.mes}`}
            mes={p.nombreMes}
            mesNum={p.mes}
            anio={p.anio}
            desdeAnual={p.desdeAnual}
            inicial={p.peticion}
            inicialAnual={p.peticionAnual}
            enviando={g.enviando && !cambiarReduccion}
            errorServidor={!cambiarReduccion ? g.error || undefined : undefined}
            onGuardar={async (v) => {
              setHecho('');
              setHechoReduccion('');
              if (await g.peticion(p.persona, v)) setHecho(textoGuardado(v, p));
            }}
          />
        </div>
      </section>
      <section className={s.seccion} aria-labelledby="mi-reduccion">
        <h2 id="mi-reduccion" className={s.tituloSeccion}>
          Tu reducción de jornada
        </h2>
        {hechoReduccion ? (
          <Banner tone="success" live>
            {hechoReduccion}
          </Banner>
        ) : null}
        {p.reducciones.length ? (
          <ul className={s.avisosCobertura}>
            {p.reducciones.map((r) => (
              <li key={r.periodo}>
                {String(r.porcentaje).replace('.', ',')} % {r.periodo}
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.texto}>Sin reducción de jornada.</p>
        )}
        <p className={s.suave}>
          Es un porcentaje de tus horas de mañana y lo gastas en los días que eliges: pídelos en <Link href="/ausencias">Ausencias</Link> como día de reducción de jornada.
          {p.dias.aprobados ? ` En ${p.nombreMes} tienes ${p.dias.aprobados}.` : ''}
          {p.dias.pendientes ? ` Por aprobar: ${p.dias.pendientes}.` : ''}
        </p>
        {cambiarReduccion ? (
          <div className={s.tarjeta}>
            <FormReduccion
              mes={p.nombreMes}
              mesNum={p.mes}
              anio={p.anio}
              desdeAnual={p.desdeAnual}
              inicial={p.porcentajeMes}
              inicialAnual={p.reduccionAnual}
              enviando={g.enviando}
              errorServidor={g.error || undefined}
              onGuardar={async (v) => {
                setHecho('');
                if (await g.reduccion(p.persona, v)) {
                  setCambiarReduccion(false);
                  setHechoReduccion(textoReduccion(v, p));
                }
              }}
            />
          </div>
        ) : (
          <div className={s.acciones}>
            <Button
              size="sm"
              icon={<Pencil aria-hidden="true" />}
              onClick={() => {
                g.setError('');
                setHecho('');
                setHechoReduccion('');
                setCambiarReduccion(true);
              }}
            >
              Cambiar la reducción
            </Button>
          </div>
        )}
      </section>
    </>
  );
}

/** Lo que pide el equipo, frente a lo que hace falta; quien gestiona lo cambia por otra persona. */
export function LoDelEquipo(
  p: Comun & {
    filas: FilaPeticionEquipo[];
    hacenFalta: number;
  },
) {
  const g = useGuardado(p);
  const [abierta, setAbierta] = useState<FilaPeticionEquipo | null>(null);
  const [hecho, setHecho] = useState('');
  const conPeticion = p.filas.filter((f) => f.peticion && f.peticion.max > 0);
  const min = conPeticion.reduce((n, f) => n + (f.peticion?.min ?? 0), 0);
  const max = conPeticion.reduce((n, f) => n + (f.peticion?.max ?? 0), 0);
  const sinPedir = p.filas.filter((f) => !f.peticion).length;
  return (
    <section className={s.seccion} aria-labelledby="del-equipo">
      <h2 id="del-equipo" className={s.tituloSeccion}>
        Lo que pide el equipo
      </h2>
      <p className={s.texto}>
        En {p.nombreMes} hacen falta {p.hacenFalta} guardias.{' '}
        {conPeticion.length
          ? `${conPeticion.length === 1 ? 'La persona que las pidió suma' : `Las ${conPeticion.length} personas que las pidieron suman`} ${min === max ? max : `de ${min} a ${max}`}.`
          : 'Nadie las ha pedido todavía.'}
        {sinPedir ? ` ${sinPedir === 1 ? 'Una persona no ha pedido nada' : `${sinPedir} personas no han pedido nada`}.` : ''}
      </p>
      {conPeticion.length && max < p.hacenFalta ? (
        <Banner tone="warning" title="No alcanza">
          Aunque todos hagan su máximo, quedan {p.hacenFalta - max} sin cubrir.
        </Banner>
      ) : null}
      {conPeticion.length && min > p.hacenFalta ? (
        <Banner tone="warning" title="Sobran mínimos">
          Los mínimos suman {min - p.hacenFalta} más de las que hacen falta: alguien quedará por debajo del suyo.
        </Banner>
      ) : null}
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      <TablaPeticiones
        filas={p.filas}
        mes={p.nombreMes}
        onCambiar={(id) => {
          g.setError('');
          setHecho('');
          setAbierta(p.filas.find((f) => f.id === id) ?? null);
        }}
      />
      <Dialog open={abierta != null} onOpenChange={(v) => !v && setAbierta(null)} title={abierta ? `Lo que pide ${abierta.nombre} para ${p.nombreMes}` : ''} kind="sheet">
        {abierta ? (
          <FormPeticion
            key={abierta.id}
            mes={p.nombreMes}
            mesNum={p.mes}
            anio={p.anio}
            desdeAnual={p.desdeAnual}
            inicial={abierta.peticion}
            inicialAnual={abierta.anual}
            otra={abierta.nombre}
            enviando={g.enviando}
            errorServidor={g.error || undefined}
            onGuardar={async (v) => {
              if (await g.peticion(abierta.id, v)) {
                setHecho(`${abierta.nombre}: ${textoGuardado(v, p).replace(/^Guardado: /, '')}`);
                setAbierta(null);
              }
            }}
          />
        ) : null}
      </Dialog>
    </section>
  );
}
