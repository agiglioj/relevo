import { AppBar } from '@/componentes/AppBar';
import { BotonPerfil } from '@/componentes/BotonPerfil';
import { exigirUnidad, textoUnidad } from '@/lib/datos';

/** La cabecera de las pantallas de la app: título, la unidad que se mira y, con varios perfiles, el botón de perfil. */
export async function Barra({ title, className }: { title: string; className?: string }) {
  const ctx = await exigirUnidad();
  return (
    <AppBar
      title={title}
      subtitle={textoUnidad(ctx.unidad)}
      className={className}
      actions={ctx.perfiles.length > 1 ? <BotonPerfil escalon={ctx.perfil.escalon} /> : undefined}
    />
  );
}
