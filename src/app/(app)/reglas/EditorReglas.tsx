'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import type { TipoCobertura } from '@/componentes/Cobertura';
import { Dialog } from '@/componentes/Dialog';
import { FormGuardiaDoble, FormRegla, GuardiaDoble, ListaReglas, type ReglaEditada, type ReglaVista } from '@/componentes/Reglas';
import { REGLA, type FilaDoble, type FilaRegla } from '@/lib/reglas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export function EditorReglas(p: {
  reglas: ReglaVista[];
  filas: FilaRegla[];
  puede: boolean;
  entidad: string;
  nodo: string;
  estamento: string;
  nombreEstamento: string;
  equipo: Array<{ id: string; nombre: string }>;
  tipos: TipoCobertura[];
  /** La cobertura vigente, de la que sale la guardia doble. */
  cobertura: FilaDoble[];
  /** Puede definir la cobertura y no hay otra programada que la sustituya. */
  puedeDoble: boolean;
  avisoDoble?: string;
}) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<FilaRegla | 'nueva' | null>(null);
  const [doble, setDoble] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const sb = clienteNavegador();
  const sigla = (id: string) => p.tipos.find((t) => t.id === id)?.sigla ?? '?';
  const tipoPorDefecto = p.tipos.find((t) => t.minutos === 1440)?.id ?? '';

  async function guardar(v: ReglaEditada) {
    setEnviando(true);
    setError('');
    const forma = REGLA[v.clave].forma;
    const valores =
      forma === 'horas'
        ? { minutos: v.minutos }
        : forma === 'compania'
          ? { tipo_turno_id: v.tipoId }
          : forma === 'tras_turno'
            ? { tipo_turno_id: v.tipoId, minutos: v.minutos, valorado: v.valorado }
            : { tipo_turno_id: v.tipoId, veces: v.veces };
    const fila = {
      clave: v.clave,
      valores,
      ...(forma === 'compania' ? { persona_id: v.personaId } : {}),
      dureza: v.dureza,
      compensable: v.dureza === 'relativa' && v.compensable,
      fuente: v.fuente || null,
      vigente_desde: v.desde || null,
      vigente_hasta: v.hasta || null,
      estamento_id: forma === 'horas' && v.todos ? null : p.estamento,
    };
    const { error: err } =
      abierta === 'nueva' || !abierta
        ? await sb.from('reglas').insert({ ...fila, entidad_id: p.entidad, nodo_id: p.nodo })
        : await sb.from('reglas').update({ ...fila, activa: v.activa }).eq('id', abierta.id);
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setAbierta(null);
    setHecho(abierta === 'nueva' ? 'Regla creada: se revisa desde ahora en cada cambio y al publicar.' : 'Regla guardada.');
    router.refresh();
  }

  async function guardarDoble(filas: FilaDoble[]) {
    setEnviando(true);
    setError('');
    const { error: err } = await sb.rpc('definir_cobertura', {
      p_nodo: p.nodo,
      p_estamento: p.estamento,
      p_filas: filas.map((f) => ({
        tipo_turno_id: f.tipo,
        clase: f.clase ?? '',
        requeridas: f.requeridas,
        tope: f.tope,
        sin_tope: f.sinTope,
        reemplaza_tipo_id: f.reemplaza,
      })),
    });
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setDoble(false);
    setHecho('Guardia doble guardada: vale desde hoy.');
    router.refresh();
  }

  const inicial: ReglaEditada =
    abierta && abierta !== 'nueva'
      ? {
          clave: abierta.clave,
          minutos: abierta.valores.minutos ?? 0,
          veces: abierta.valores.veces ?? 0,
          valorado: abierta.valores.valorado ?? false,
          personaId: abierta.persona_id ?? '',
          tipoId: abierta.valores.tipo_turno_id ?? tipoPorDefecto,
          dureza: abierta.dureza,
          compensable: abierta.compensable,
          fuente: abierta.fuente ?? '',
          desde: abierta.vigente_desde ?? '',
          hasta: abierta.vigente_hasta ?? '',
          activa: abierta.activa,
          todos: !abierta.estamento_id,
        }
      : {
          clave: 'descanso_entre_turnos',
          minutos: 0,
          veces: 0,
          valorado: true,
          personaId: '',
          tipoId: tipoPorDefecto,
          dureza: 'relativa',
          compensable: false,
          fuente: '',
          desde: '',
          hasta: '',
          activa: true,
          todos: false,
        };

  return (
    <>
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      {p.puede ? (
        <div className={s.acciones}>
          <Button
            variant="primary"
            icon={<Plus aria-hidden="true" />}
            onClick={() => {
              setError('');
              setHecho('');
              setAbierta('nueva');
            }}
          >
            Añadir una regla
          </Button>
        </div>
      ) : null}
      <ListaReglas
        reglas={p.reglas}
        onEditar={(id) => {
          setError('');
          setHecho('');
          setAbierta(p.filas.find((x) => x.id === id) ?? null);
        }}
      />
      <section className={s.seccion} aria-labelledby="doble">
        <h2 id="doble" className={s.tituloSeccion}>
          Guardia doble
        </h2>
        <p className={s.suave}>
          Cuando un turno va con una persona más, esa persona ocupa el lugar de otro turno ese día y no sale como de más. La regla de compañía se apoya en esto.
        </p>
        <GuardiaDoble
          filas={p.cobertura}
          sigla={sigla}
          onCambiar={
            p.puedeDoble
              ? () => {
                  setError('');
                  setHecho('');
                  setDoble(true);
                }
              : undefined
          }
        />
        {p.avisoDoble ? <p className={s.suave}>{p.avisoDoble}</p> : null}
      </section>
      <Dialog open={abierta != null} onOpenChange={(v) => !v && setAbierta(null)} title={abierta === 'nueva' ? 'Nueva regla' : 'Cambiar la regla'} kind="sheet">
        {abierta ? (
          <FormRegla
            key={abierta === 'nueva' ? 'nueva' : abierta.id}
            inicial={inicial}
            estamento={p.nombreEstamento}
            equipo={p.equipo}
            tipos={p.tipos}
            nueva={abierta === 'nueva'}
            enviando={enviando}
            errorServidor={error || undefined}
            onGuardar={guardar}
          />
        ) : null}
      </Dialog>
      <Dialog open={doble} onOpenChange={(v) => !v && setDoble(false)} title="Guardia doble" kind="sheet">
        {doble ? <FormGuardiaDoble filas={p.cobertura} tipos={p.tipos} enviando={enviando} errorServidor={error || undefined} onGuardar={guardarDoble} /> : null}
      </Dialog>
    </>
  );
}
