import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { contexto, textoUnidad } from '@/lib/datos';
import { Aceptar } from './Aceptar';
import s from '../entrar/entrar.module.css';

export const metadata: Metadata = { title: 'Bienvenida · Relevo' };

// La primera vez: qué guarda Relevo y quién lo ve. Se acepta una vez y queda registrado.
export default async function Bienvenida() {
  const ctx = await contexto();
  if (!ctx) redirect('/entrar');
  if (!ctx.perfil) redirect(ctx.perfiles.length ? '/perfil' : '/sin-unidad');
  if (!ctx.persona) redirect('/sin-unidad');
  if (ctx.consentido) redirect('/');
  return (
    <main className={s.pagina}>
      <div className={s.caja}>
        <div>
          <h1 className={s.marca}>Hola, {ctx.persona.nombre}</h1>
          <p className={s.bajada}>{textoUnidad(ctx.unidad)}</p>
        </div>
        <p className={s.texto}>Antes de entrar, lo que guarda Relevo y quién lo ve:</p>
        <ul className={s.lista}>
          <li>Tu nombre, tu correo y tus turnos, para organizar los turnos de la unidad.</li>
          <li>Tus turnos los ven tus compañeros de la unidad. Tu correo, solo tú y quien gestiona la unidad.</li>
          <li>Lo que pidas (cambios y ausencias) lo ven quienes intervienen y quien lo aprueba.</li>
          <li>Relevo no guarda datos de salud. No los escribas en mensajes ni notas.</li>
        </ul>
        <p className={s.pie}>Los datos se guardan en servidores de la Unión Europea. Puedes pedir que se borren a quien administra la app en tu centro.</p>
        <Aceptar entidadId={ctx.persona.entidadId} personaId={ctx.persona.id} />
      </div>
    </main>
  );
}
