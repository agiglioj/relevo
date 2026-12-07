'use client';

import { useId, useState, type ReactNode } from 'react';
import { Info, OctagonX, ShieldCheck, TriangleAlert } from 'lucide-react';
import { cx } from '@/lib/cx';
import { useFocoEnError } from '@/lib/foco';
import { Badge } from './Badge';
import { Button } from './Button';
import { TextArea } from './Field';
import s from './AvisoRegla.module.css';

export type TipoAviso = 'informativa' | 'forzable' | 'bloqueante';

/**
 * Aviso de regla (S12, S15, S18). informativa: dentro de los límites, para saberlo.
 * forzable: regla relativa; el jefe puede seguir si escribe el motivo, que queda registrado.
 * bloqueante: regla absoluta; no se puede seguir.
 */
export function AvisoRegla({
  tipo,
  titulo,
  children,
  fuente,
  forzado,
  onForzar,
}: {
  tipo: TipoAviso;
  titulo: string;
  children?: ReactNode;
  /** De dónde sale la regla: «Norma de la unidad». */
  fuente?: string;
  forzado?: { por: string; motivo: string; compensacion?: string };
  onForzar?: (motivo: string) => void;
}) {
  const id = useId();
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string>();
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const tono = tipo === 'bloqueante' ? 'danger' : tipo === 'forzable' ? 'warning' : 'info';
  const icono =
    tipo === 'bloqueante' ? <OctagonX aria-hidden="true" /> : tipo === 'forzable' ? <TriangleAlert aria-hidden="true" /> : <Info aria-hidden="true" />;

  return (
    <section className={cx(s.aviso, s[tono])} aria-labelledby={id}>
      <div className={s.head}>
        {icono}
        <h3 id={id} className={s.titulo}>
          {titulo}
        </h3>
        {tipo === 'forzable' && !forzado ? (
          <Badge tone="warning" className={s.insignia}>
            Se puede forzar
          </Badge>
        ) : null}
        {tipo === 'bloqueante' ? (
          <Badge tone="danger" className={s.insignia}>
            No se puede forzar
          </Badge>
        ) : null}
        {forzado ? (
          <Badge tone="neutral" className={s.insignia}>
            Forzada
          </Badge>
        ) : null}
      </div>
      {children ? <div className={s.detalle}>{children}</div> : null}
      {fuente ? <p className={s.fuente}>Regla: {fuente}</p> : null}

      {tipo === 'forzable' && !forzado ? (
        <form
          ref={formRef}
          className={s.forzar}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (motivo.trim().length < 3) {
              setError('Escribe el motivo: queda registrado con tu nombre.');
              setFallos((n) => n + 1);
              return;
            }
            setError(undefined);
            onForzar?.(motivo.trim());
          }}
        >
          <TextArea
            label="Motivo para forzar"
            rows={2}
            required
            value={motivo}
            onChange={(e) => {
              setMotivo(e.target.value);
              if (error) setError(undefined);
            }}
            error={error}
            placeholder="Cobertura mínima en Navidad"
          />
          <div className={s.botones}>
            <Button type="submit" variant="secondary">
              Forzar con motivo
            </Button>
          </div>
        </form>
      ) : null}

      {forzado ? (
        <div className={s.registro}>
          <ShieldCheck aria-hidden="true" />
          <p>
            Forzada por {forzado.por}: «{forzado.motivo}».
            {forzado.compensacion ? ` ${forzado.compensacion}` : ''}
          </p>
        </div>
      ) : null}
    </section>
  );
}
