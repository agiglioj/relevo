import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Building2, IdCard, ShieldCheck } from 'lucide-react';
import { contexto, textoUnidad, type Perfil } from '@/lib/datos';
import s from '../entrar/entrar.module.css';
import p from './perfil.module.css';

export const metadata: Metadata = { title: 'Perfil · Relevo' };

function Icono({ tipo }: { tipo: Perfil['tipo'] }) {
  if (tipo === 'administracion') return <ShieldCheck aria-hidden="true" />;
  if (tipo === 'cargo') return <Building2 aria-hidden="true" />;
  return <IdCard aria-hidden="true" />;
}

// Con qué perfil se trabaja en este dispositivo. Se llega al entrar, si hay más de uno, y desde el
// botón «Perfil» de la cabecera.
export default async function PaginaPerfil() {
  const ctx = await contexto();
  if (!ctx) redirect('/entrar');
  if (!ctx.perfiles.length) redirect('/sin-unidad');
  return (
    <main className={s.pagina}>
      <div className={s.caja}>
        <div>
          <h1 className={s.marca}>Relevo</h1>
          <p className={s.bajada}>¿Con qué perfil vas a trabajar?</p>
        </div>
        <ul className={p.lista}>
          {ctx.perfiles.map((f) => {
            const actual = ctx.perfil?.valor === f.valor;
            return (
              <li key={f.valor}>
                <form action="/perfil/elegir" method="post">
                  <input type="hidden" name="perfil" value={f.valor} />
                  <button type="submit" className={p.opcion} aria-current={actual ? 'true' : undefined}>
                    <Icono tipo={f.tipo} />
                    <span className={p.textos}>
                      <span className={p.escalon}>{f.escalon}</span>
                      <span className={p.donde}>
                        {textoUnidad(f.unidad)} · {f.unidad.estamento}
                      </span>
                    </span>
                    {actual ? <span className={p.ahora}>Ahora</span> : null}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
        <p className={s.pie}>Lo cambias cuando quieras con el botón de perfil, arriba en cada pantalla.</p>
        <form action="/salir" method="post">
          <button type="submit" className={s.enlace}>
            Salir
          </button>
        </form>
      </div>
    </main>
  );
}
