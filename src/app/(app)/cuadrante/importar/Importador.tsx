'use client';

// Importar la planilla (S12): el archivo, cómo se lee (la primera vez), las personas, la revisión
// día por día contra lo que ya hay en Relevo y la confirmación. Nada se crea hasta el final; lo
// nuevo entra en borrador y lo publicado que cambie se avisa a quien le toca.

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import {
  ArchivoPlanilla,
  ComoSeLee,
  PasosImportar,
  PersonasPlanilla,
  PieImportar,
  ResumenImportacion,
  RevisionImportacion,
  type DiaImportado,
  type TurnoImportado,
} from '@/componentes/Importar';
import { fechaConAnio } from '@/lib/fechas';
import { MESES } from '@/lib/planilla';
import { comoJson } from '@/lib/supabase/base';
import { clienteNavegador } from '@/lib/supabase/navegador';
import type { DiaApi, RespuestaImportar, TurnoApi } from '@/lib/importar';
import s from '../../app.module.css';

type Resultado = { dias: number; creados: number; borrados: number; anulados: number; avisados: number; cobertura: Array<{ fecha: string; sigla: string; falta: number; de_mas: number }> };

function aTurnoImportado(t: TurnoApi, fuera: Set<string>): TurnoImportado {
  const quien = (texto: string | null) => (texto === null ? 'sin cubrir' : fuera.has(texto) ? `${texto} (no se importa)` : texto);
  return {
    sigla: t.sigla,
    color: t.color,
    nombre: t.nombre,
    tramos: t.tramos.length === 1 ? [quien(t.tramos[0].texto)] : t.tramos.map((tr) => `${quien(tr.texto)} ${tr.inicio}–${tr.fin}`),
  };
}

export function Importador({ nodo, estamento, unidad }: { nodo: string; estamento: string; unidad: string }) {
  const [paso, setPaso] = useState(1);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [r, setR] = useState<RespuestaImportar | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState('');
  const [marcas, setMarcas] = useState<{ valores: Record<string, string>; huecos: boolean } | null>(null);
  const [eleccion, setEleccion] = useState<Record<string, string>>({});
  const [decisiones, setDecisiones] = useState<Record<string, 'planilla' | 'relevo'>>({});
  const [otraHoja, setOtraHoja] = useState<string[]>([]);
  const [importando, setImportando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  async function leer(f: File, extra: { marcas?: typeof marcas; nombres?: Record<string, string>; otraHoja?: string[] } = {}) {
    setLeyendo(true);
    setError('');
    const datos = new FormData();
    datos.append('archivo', f);
    if (extra.marcas) datos.append('marcas', JSON.stringify(extra.marcas));
    if (extra.nombres) datos.append('nombres', JSON.stringify(extra.nombres));
    if (extra.otraHoja?.length) datos.append('otraHoja', JSON.stringify(extra.otraHoja));
    try {
      const res = await fetch('/api/importar', { method: 'POST', body: datos });
      const cuerpo = await res.json();
      if (!res.ok) throw new Error(cuerpo.error ?? 'No se pudo leer la planilla.');
      const resp = cuerpo as RespuestaImportar;
      setR(resp);
      setEleccion(Object.fromEntries(resp.nombres.map((n) => [n.texto, n.persona])));
      return resp;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo leer la planilla.');
      return null;
    } finally {
      setLeyendo(false);
    }
  }

  const fuera = useMemo(() => new Set(Object.entries(eleccion).filter(([, v]) => v === 'fuera').map(([k]) => k)), [eleccion]);
  const decision = (d: DiaApi) => decisiones[d.fecha] ?? (d.protegido || d.estado === 'solo_relevo' ? 'relevo' : 'planilla');

  const meses = useMemo(() => {
    if (!r) return [];
    const grupos = new Map<string, DiaImportado[]>();
    for (const d of r.dias) {
      const clave = d.fecha.slice(0, 7);
      const dia: DiaImportado = {
        fecha: d.fecha,
        corto: d.corto,
        largo: d.largo,
        clase: d.clase,
        festivo: d.festivo,
        estado: d.estado,
        turnos: d.turnos.map((t) => aTurnoImportado(t, fuera)),
        entran: d.entran,
        salen: d.salen,
        protegido: d.protegido ?? undefined,
        publicado: d.publicado,
        afectados: d.afectados,
        avisos: d.avisos,
        otraHoja: d.otraHoja ? { bloque: d.otraHoja.bloque, turnos: d.otraHoja.turnos.map((t) => aTurnoImportado(t, fuera)) } : undefined,
        bloque: d.bloque,
        decision: decision(d),
        hoja: otraHoja.includes(d.fecha) ? 'otra' : 'propia',
      };
      grupos.set(clave, [...(grupos.get(clave) ?? []), dia]);
    }
    return [...grupos.entries()].map(([clave, dias]) => {
      const [a, m] = clave.split('-').map(Number);
      return { clave, nombre: `${MESES[m - 1].charAt(0).toLocaleUpperCase('es-ES')}${MESES[m - 1].slice(1)} de ${a}`, dias };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, fuera, decisiones, otraHoja]);

  const cuenta = useMemo(() => {
    const c = { nuevos: 0, turnosNuevos: 0, cambian: 0, publicados: 0, iguales: 0, quedan: 0 };
    for (const d of r?.dias ?? []) {
      if (d.estado === 'igual') c.iguales++;
      else if (d.estado === 'nuevo') {
        c.nuevos++;
        c.turnosNuevos += d.turnos.length;
      } else if (d.estado === 'cambia') {
        if (decision(d) === 'planilla') {
          c.cambian++;
          if (d.publicado) c.publicados++;
        } else c.quedan++;
      } else c.quedan++;
    }
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, decisiones]);

  const sinElegir = r ? r.nombres.filter((n) => !eleccion[n.texto]).length : 0;

  async function importar() {
    if (!r) return;
    setImportando(true);
    setError('');
    const dias = r.dias
      .filter((d) => (d.estado === 'nuevo' || d.estado === 'cambia') && decision(d) === 'planilla')
      .map((d) => ({
        fecha: d.fecha,
        turnos: d.turnos.flatMap((t) => {
          const tramos = t.tramos.map((tr) => ({ persona_id: tr.texto !== null && fuera.has(tr.texto) ? null : tr.persona, inicio: tr.inicio, fin: tr.fin }));
          if (t.tramos.length === 1 && t.tramos[0].texto !== null && tramos[0].persona_id === null) return [];
          return [{ tipo_turno_id: t.tipo, tramos }];
        }),
      }));
    const sugeridos = new Map(r.nombres.map((n) => [n.texto, n]));
    const nombres = Object.entries(eleccion)
      .filter(([texto, persona]) => persona && persona !== 'fuera' && (sugeridos.get(texto)?.encontrado !== 'apellido' || sugeridos.get(texto)?.persona !== persona))
      .map(([texto, persona]) => ({ texto, persona_id: persona }));
    const { data, error: err } = await clienteNavegador().rpc('importar_turnos', {
      p_nodo: nodo,
      p_estamento: estamento,
      p_dias: dias,
      p_formato: !r.formatoGuardado || marcas ? comoJson(r.formato) : undefined,
      p_nombres: nombres,
    });
    setImportando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setResultado(data as Resultado);
  }

  if (resultado) {
    const primerMes = r?.desde?.slice(0, 7);
    return (
      <section className={s.seccion} aria-live="polite">
        <Banner tone="success" title="Planilla importada">
          {resultado.creados === 1 ? 'Entró 1 turno' : `Entraron ${resultado.creados} turnos`} en {resultado.dias === 1 ? '1 día' : `${resultado.dias} días`}
          {resultado.borrados ? `; se quitaron ${resultado.borrados} borradores` : ''}
          {resultado.anulados ? `; se anularon ${resultado.anulados} turnos publicados` : ''}
          {resultado.avisados ? ` y se avisó a ${resultado.avisados === 1 ? '1 persona' : `${resultado.avisados} personas`}` : ''}. Lo nuevo está en borrador: el equipo no lo ve hasta que publiques.
        </Banner>
        {resultado.cobertura.length ? (
          <Banner tone="warning" title="Cobertura por revisar">
            <ul className={s.avisosCobertura}>
              {resultado.cobertura.slice(0, 15).map((c, i) => (
                <li key={i}>
                  {fechaConAnio(c.fecha)}: {c.sigla} {c.falta ? `falta ${c.falta}` : `sobra ${c.de_mas}`}
                </li>
              ))}
              {resultado.cobertura.length > 15 ? <li>Y {resultado.cobertura.length - 15} más.</li> : null}
            </ul>
          </Banner>
        ) : null}
        <div className={s.acciones}>
          <Link className={`${s.botonEnlace} ${s.botonEnlacePrimario}`} href={`/cuadrante${primerMes ? `?mes=${primerMes}` : ''}`}>
            <CalendarDays aria-hidden="true" /> Ver el cuadrante y publicar
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className={s.seccion}>
      <PasosImportar actual={paso} />
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}

      {paso === 1 ? (
        <ArchivoPlanilla
          unidad={unidad}
          estado={leyendo ? 'leyendo' : 'vacio'}
          archivo={archivo?.name}
          onElegir={async (f) => {
            setArchivo(f);
            setMarcas(null);
            setDecisiones({});
            setOtraHoja([]);
            const resp = await leer(f);
            if (resp) setPaso(resp.formatoGuardado ? 3 : 2);
          }}
        />
      ) : null}

      {paso === 2 && r ? (
        <>
          <ComoSeLee
            franjas={r.franjas}
            marcas={r.marcas}
            tipos={r.tipos.map((t) => ({ id: t.id, nombre: `${t.sigla}: ${t.nombre}` }))}
            combinadas={r.combinadas}
            huecosInicial={r.formato.huecos === 'primero'}
            onCambio={(valores, huecos) => setMarcas({ valores, huecos })}
          />
          <PieImportar>
            <Button onClick={() => setPaso(1)}>Otro archivo</Button>
            <Button
              variant="primary"
              loading={leyendo}
              onClick={async () => {
                if (marcas && archivo) {
                  const resp = await leer(archivo, { marcas });
                  if (!resp) return;
                }
                setPaso(3);
              }}
            >
              Seguir
            </Button>
          </PieImportar>
        </>
      ) : null}

      {paso === 3 && r ? (
        <>
          {r.avisosGenerales.length ? (
            <Banner tone="info" title="Al leer la planilla">
              <ul className={s.avisosCobertura}>
                {r.avisosGenerales.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </Banner>
          ) : null}
          <PersonasPlanilla key={r.archivo + r.nombres.length} nombres={r.nombres} personas={r.personas} onCambio={setEleccion} />
          <PieImportar>
            <Button onClick={() => setPaso(r.formatoGuardado ? 1 : 2)}>Atrás</Button>
            <Button
              variant="primary"
              loading={leyendo}
              disabled={sinElegir > 0}
              onClick={async () => {
                if (!archivo) return;
                const resp = await leer(archivo, { marcas: marcas ?? undefined, nombres: eleccion, otraHoja });
                if (resp) setPaso(4);
              }}
            >
              Seguir
            </Button>
          </PieImportar>
        </>
      ) : null}

      {paso === 4 && r ? (
        <>
          <RevisionImportacion
            meses={meses}
            resumen={`Del ${r.desde ? fechaConAnio(r.desde) : '?'} al ${r.hasta ? fechaConAnio(r.hasta) : '?'}: ${cuenta.nuevos} días nuevos, ${r.dias.filter((d) => d.estado === 'cambia').length} que cambian y ${cuenta.iguales} iguales a lo que ya hay.`}
            onDecision={(fecha, v) => setDecisiones((d) => ({ ...d, [fecha]: v }))}
            onHoja={async (fecha, v) => {
              if (!archivo) return;
              const lista = v === 'otra' ? [...new Set([...otraHoja, fecha])] : otraHoja.filter((x) => x !== fecha);
              setOtraHoja(lista);
              await leer(archivo, { marcas: marcas ?? undefined, nombres: eleccion, otraHoja: lista });
            }}
          />
          <PieImportar>
            <Button onClick={() => setPaso(3)}>Atrás</Button>
            <Button variant="primary" disabled={leyendo} onClick={() => setPaso(5)}>
              Seguir
            </Button>
          </PieImportar>
        </>
      ) : null}

      {paso === 5 && r ? (
        <ResumenImportacion
          desde={r.desde ? fechaConAnio(r.desde) : '?'}
          hasta={r.hasta ? fechaConAnio(r.hasta) : '?'}
          lineas={[
            `${cuenta.nuevos === 1 ? 'Un día nuevo' : `${cuenta.nuevos} días nuevos`}, con ${cuenta.turnosNuevos} turnos, entran en borrador.`,
            cuenta.cambian ? `${cuenta.cambian === 1 ? 'Un día cambia' : `${cuenta.cambian} días cambian`} según la planilla${cuenta.publicados ? ` (${cuenta.publicados} ya publicados: se avisa a quien le toca)` : ''}.` : 'Ningún día de Relevo cambia.',
            `${cuenta.iguales === 1 ? 'Un día igual' : `${cuenta.iguales} días iguales`} y ${cuenta.quedan === 1 ? 'uno que se deja' : `${cuenta.quedan} que se dejan`} como están en Relevo.`,
            fuera.size ? `No se importan los turnos de ${[...fuera].join(', ')}.` : 'Todas las personas de la planilla tienen su ficha en Relevo.',
          ]}
          importando={importando}
          onVolver={() => setPaso(4)}
          onImportar={importar}
        />
      ) : null}
    </section>
  );
}
