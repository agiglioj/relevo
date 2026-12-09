import { IdCard } from 'lucide-react';
import { cx } from '@/lib/cx';
import b from './Button.module.css';
import s from './BotonPerfil.module.css';

/**
 * El perfil con que se trabaja, en la cabecera de cada pantalla. Lleva al selector de perfiles.
 * Solo se pinta si la persona tiene más de uno.
 */
export function BotonPerfil({ escalon }: { escalon: string }) {
  return (
    <a href="/perfil" className={cx(b.btn, b.secondary, b.sm, s.perfil)} aria-label={`Perfil: ${escalon}. Cambiar de perfil`} title="Cambiar de perfil">
      <IdCard aria-hidden="true" />
      <span className={b.label}>{escalon}</span>
    </a>
  );
}
