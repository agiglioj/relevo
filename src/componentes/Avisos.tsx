'use client';

import { useId, type ReactNode } from 'react';
import { ArrowLeftRight, CalendarDays, CircleCheck, ClipboardCheck, Hand, UserX } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Button } from './Button';
import s from './Avisos.module.css';

export type TipoAvisoApp = 'cuadrante' | 'por_aprobar' | 'solicitud' | 'oferta' | 'resultado' | 'por_cambiar';

const ICONO: Record<TipoAvisoApp, ReactNode> = {
  cuadrante: <CalendarDays aria-hidden="true" />,
  por_aprobar: <ClipboardCheck aria-hidden="true" />,
  solicitud: <ArrowLeftRight aria-hidden="true" />,
  oferta: <Hand aria-hidden="true" />,
  resultado: <CircleCheck aria-hidden="true" />,
  por_cambiar: <UserX aria-hidden="true" />,
};

export interface AvisoVista {
  id: string;
  tipo: TipoAvisoApp;
  texto: string;
  /** «Hace 5 min», «Ayer, 21:40» */
  cuando: string;
  leido?: boolean;
  href?: string;
}

/** Aviso en la app: lo mismo que llega por push o por correo, con su enlace al sitio exacto. */
export function FilaAviso({ aviso }: { aviso: AvisoVista }) {
  return (
    <li>
      <a href={aviso.href ?? '#'} className={cx(s.fila, !aviso.leido && s.nuevo)}>
        <span className={s.icono}>{ICONO[aviso.tipo]}</span>
        <span className={s.textos}>
          <span className={s.texto}>{aviso.texto}</span>
          <span className={s.cuando}>{aviso.cuando}</span>
        </span>
        {!aviso.leido ? (
          <span className={s.punto}>
            <span className="sr-only">sin leer</span>
          </span>
        ) : null}
      </a>
    </li>
  );
}

export function ListaAvisos({ avisos, onMarcarTodo }: { avisos: AvisoVista[]; onMarcarTodo?: () => void }) {
  const id = useId();
  const sinLeer = avisos.filter((a) => !a.leido).length;
  return (
    <section className={s.panel} aria-labelledby={id}>
      <div className={s.head}>
        <h3 id={id} className={s.titulo}>
          Avisos
          {sinLeer ? <span className="sr-only">, {sinLeer} sin leer</span> : null}
        </h3>
        {sinLeer ? (
          <Button variant="ghost" size="sm" onClick={onMarcarTodo}>
            Marcar todo como leído
          </Button>
        ) : null}
      </div>
      <ul className={s.lista}>
        {avisos.map((a) => (
          <FilaAviso key={a.id} aviso={a} />
        ))}
      </ul>
    </section>
  );
}
