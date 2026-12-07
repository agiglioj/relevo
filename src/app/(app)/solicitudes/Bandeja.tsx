'use client';

// Las bandejas de cambios: responder a un colega, cancelar lo mío y, para el jefe, aprobar o
// rechazar (con motivo si se aprueba incumpliendo una regla relativa).

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { TextArea } from '@/componentes/Field';
import { TarjetaSolicitud, type RolSolicitud, type TurnoRef } from '@/componentes/Solicitudes';
import { clienteNavegador } from '@/lib/supabase/navegador';
import type { EstadoSolicitud, TipoSolicitud } from '@/lib/turnos';
import s from '../app.module.css';

export interface SolicitudVista {
  id: string;
  tipo: TipoSolicitud;
  estado: EstadoSolicitud;
  rol: RolSolicitud;
  titulo: string;
  meta: string;
  mio?: TurnoRef;
  suyo?: TurnoRef;
  etiquetaMio?: string;
  etiquetaSuyo?: string;
  mensaje?: string;
  esperando?: string;
  motivo?: string;
}

const RESULTADO: Record<string, string> = {
  aprobada: 'Hecho: el cambio queda aplicado y el cuadrante ya lo muestra.',
  pendiente_jefe: 'Aceptada. Ahora la tiene que aprobar el jefe.',
  rechazada: 'Rechazada. Se avisa a quien la pidió.',
  caducada: 'Esa solicitud ya había caducado.',
};

export function Bandeja({
  tocaResponder,
  enviadas,
  enCurso,
  hechas,
  recienEnviada,
}: {
  tocaResponder: SolicitudVista[];
  enviadas: SolicitudVista[];
  enCurso: SolicitudVista[];
  hechas: SolicitudVista[];
  recienEnviada: boolean;
}) {
  const router = useRouter();
  const [cargando, setCargando] = useState<{ id: string; que: 'aceptar' | 'rechazar' | 'cancelar' } | null>(null);
  const [aviso, setAviso] = useState(recienEnviada ? 'Enviada. Te avisamos cuando responda.' : '');
  const [error, setError] = useState('');
  const [forzar, setForzar] = useState<{ id: string; texto: string } | null>(null);
  const [motivo, setMotivo] = useState('');
  const sb = clienteNavegador();

  async function hacer(v: SolicitudVista, que: 'aceptar' | 'rechazar' | 'cancelar', extra?: { forzar: boolean; motivo: string }) {
    setCargando({ id: v.id, que });
    setError('');
    setAviso('');
    let res;
    if (que === 'cancelar') res = await sb.rpc('cancelar_solicitud', { p_solicitud: v.id });
    else if (v.rol === 'aprobar')
      res = await sb.rpc('resolver_solicitud', { p_solicitud: v.id, p_aprueba: que === 'aceptar', p_motivo: extra?.motivo ?? null, p_forzar: extra?.forzar ?? false });
    else res = await sb.rpc('responder_solicitud', { p_solicitud: v.id, p_acepta: que === 'aceptar', p_mensaje: null });
    setCargando(null);
    if (res.error) {
      if (res.error.code === 'RG002' && v.rol === 'aprobar') {
        setForzar({ id: v.id, texto: res.error.message });
        return;
      }
      setError(res.error.message);
      return;
    }
    const estado = typeof res.data === 'string' ? res.data : '';
    setAviso(que === 'cancelar' ? 'Cancelada.' : (RESULTADO[estado] ?? 'Hecho.'));
    router.refresh();
  }

  const tarjetas = (lista: SolicitudVista[]) => (
    <ul className={s.lista}>
      {lista.map((v) => (
        <li key={v.id} id={`s-${v.id}`}>
          <TarjetaSolicitud
            tipo={v.tipo}
            estado={v.estado}
            rol={v.rol}
            titulo={v.titulo}
            meta={v.meta}
            mio={v.mio}
            suyo={v.suyo}
            etiquetaMio={v.etiquetaMio}
            etiquetaSuyo={v.etiquetaSuyo}
            mensaje={v.mensaje ?? v.motivo}
            esperando={v.esperando}
            cargando={cargando?.id === v.id ? cargando.que : undefined}
            onAceptar={() => hacer(v, 'aceptar')}
            onRechazar={() => hacer(v, 'rechazar')}
            onCancelar={() => hacer(v, 'cancelar')}
          />
        </li>
      ))}
    </ul>
  );
  const objetivo = [...tocaResponder, ...enviadas, ...enCurso, ...hechas].find((v) => v.id === forzar?.id);
  return (
    <>
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      {aviso ? (
        <Banner tone="success" live>
          {aviso}
        </Banner>
      ) : null}
      {tocaResponder.length ? (
        <section className={s.seccion} aria-labelledby="toca">
          <h2 id="toca" className={s.tituloSeccion}>
            Te toca
          </h2>
          {tarjetas(tocaResponder)}
        </section>
      ) : null}
      {enviadas.length ? (
        <section className={s.seccion} aria-labelledby="enviadas">
          <h2 id="enviadas" className={s.tituloSeccion}>
            Lo que has pedido
          </h2>
          {tarjetas(enviadas)}
        </section>
      ) : null}
      {enCurso.length ? (
        <section className={s.seccion} aria-labelledby="curso">
          <h2 id="curso" className={s.tituloSeccion}>
            En curso
          </h2>
          {tarjetas(enCurso)}
        </section>
      ) : null}
      {hechas.length ? (
        <section className={s.seccion} aria-labelledby="hechas">
          <h2 id="hechas" className={s.tituloSeccion}>
            Hechas
          </h2>
          {tarjetas(hechas)}
        </section>
      ) : null}
      <Dialog
        open={!!forzar}
        onOpenChange={(a) => !a && setForzar(null)}
        title="Se incumple una regla"
        description={forzar?.texto}
        footer={
          <>
            <Button onClick={() => setForzar(null)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!objetivo || motivo.trim().length < 3) {
                  setError('Escribe el motivo para aprobar igualmente.');
                  return;
                }
                setForzar(null);
                void hacer(objetivo, 'aceptar', { forzar: true, motivo: motivo.trim() });
              }}
            >
              Aprobar igualmente
            </Button>
          </>
        }
      >
        <TextArea label="Motivo" hint="Queda registrado con tu nombre." rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </Dialog>
    </>
  );
}
