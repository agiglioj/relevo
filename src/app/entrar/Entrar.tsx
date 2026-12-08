'use client';

// Entrar (S24): el correo y un código de seis cifras que llega por correo. Nadie guarda ni
// recupera contraseñas. La primera vez, la cuenta se une a la ficha que dio de alta la unidad.

import { useEffect, useState, type FormEvent } from 'react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { TextField } from '@/componentes/Field';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from './entrar.module.css';

const ESPERA = 60;

export function Entrar({ volver, error: errorInicial }: { volver: string; error?: string }) {
  const [paso, setPaso] = useState<'correo' | 'codigo'>('correo');
  const [correo, setCorreo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState(errorInicial ?? '');
  const [ocupado, setOcupado] = useState(false);
  const [espera, setEspera] = useState(0);

  useEffect(() => {
    if (espera <= 0) return;
    const t = window.setTimeout(() => setEspera((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [espera]);

  async function pedirCodigo(e?: FormEvent) {
    e?.preventDefault();
    const limpio = correo.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(limpio)) {
      setError('Escribe tu correo completo, por ejemplo nombre@hospital.es.');
      return;
    }
    setOcupado(true);
    setError('');
    const { error: err } = await clienteNavegador().auth.signInWithOtp({
      email: limpio,
      options: { shouldCreateUser: true, emailRedirectTo: `${window.location.origin}/auth/callback?volver=${encodeURIComponent(volver)}` },
    });
    setOcupado(false);
    if (err) {
      // 403: la base no deja crear la cuenta de un correo que nadie dio de alta (hook_antes_de_crear_usuario).
      setError(
        err.status === 429
          ? 'Has pedido varios códigos seguidos. Espera un minuto y vuelve a intentarlo.'
          : err.status === 403 || /dado de alta/i.test(err.message)
            ? 'Ese correo no está dado de alta en Relevo. Entra con el que dio de alta tu unidad o pide que te den de alta.'
            : 'No se pudo mandar el código. Revisa el correo y vuelve a intentarlo.',
      );
      return;
    }
    setCorreo(limpio);
    setPaso('codigo');
    setEspera(ESPERA);
  }

  async function comprobar(e: FormEvent) {
    e.preventDefault();
    const limpio = codigo.replace(/\D/g, '');
    if (limpio.length !== 6) {
      setError('El código tiene seis cifras.');
      return;
    }
    setOcupado(true);
    setError('');
    const sb = clienteNavegador();
    const { error: err } = await sb.auth.verifyOtp({ email: correo, token: limpio, type: 'email' });
    if (err) {
      setOcupado(false);
      setError('Ese código no vale o ya caducó. Pide otro.');
      return;
    }
    await sb.rpc('vincular_cuenta');
    // Navegación completa: la primera página ya se pide con la sesión nueva en las cookies.
    window.location.assign(volver === '/' ? '/mi-horario' : volver);
  }

  return (
    <main className={s.pagina}>
      <div className={s.caja}>
        <div>
          <h1 className={s.marca}>Relevo</h1>
          <p className={s.bajada}>Turnos y guardias de tu unidad</p>
        </div>
        {error ? (
          <Banner tone="danger" live>
            {error}
          </Banner>
        ) : null}
        {paso === 'correo' ? (
          <form className={s.form} onSubmit={pedirCodigo} noValidate>
            <TextField
              label="Tu correo"
              hint="El que dio de alta tu unidad. Te mandamos un código para entrar."
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
            />
            <Button type="submit" variant="primary" block loading={ocupado}>
              Enviarme el código
            </Button>
          </form>
        ) : (
          <form className={s.form} onSubmit={comprobar} noValidate>
            <p className={s.texto} aria-live="polite">
              Te hemos mandado un código a <strong>{correo}</strong>. Caduca en una hora.
            </p>
            <TextField
              className={s.codigo}
              label="Código"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              required
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
            />
            <Button type="submit" variant="primary" block loading={ocupado}>
              Entrar
            </Button>
            <p className={s.pie}>
              ¿No llega? Mira en el correo no deseado o{' '}
              <button type="button" className={s.enlace} disabled={espera > 0 || ocupado} onClick={() => pedirCodigo()}>
                {espera > 0 ? `pide otro en ${espera} s` : 'pide otro'}
              </button>
              . ¿Otro correo?{' '}
              <button
                type="button"
                className={s.enlace}
                onClick={() => {
                  setPaso('correo');
                  setCodigo('');
                  setError('');
                }}
              >
                Cámbialo
              </button>
              .
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
