import type { CSSProperties } from 'react';
import { cx } from '@/lib/cx';
import s from './Skeleton.module.css';

/** Bloque gris de carga. Sin animación si la persona pidió menos movimiento. */
export function Bone({ width, height = 14, round = false, className }: { width?: number | string; height?: number; round?: boolean; className?: string }) {
  const estilo: CSSProperties = { width, height, borderRadius: round ? '50%' : undefined };
  return <span className={cx(s.bone, className)} style={estilo} aria-hidden="true" />;
}

/** Lista cargando: avisa una vez al lector de pantalla y pinta filas de relleno. */
export function SkeletonList({ rows = 3, label = 'Cargando' }: { rows?: number; label?: string }) {
  return (
    <div aria-busy="true" role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div className={s.row} key={i}>
          <Bone width={36} height={36} round />
          <div className={s.lines}>
            <Bone width="55%" />
            <Bone width="35%" height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}
