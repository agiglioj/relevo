'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeftRight } from 'lucide-react';
import { EmptyState } from '@/componentes/Banner';
import { FormPermuta, type OpcionTurno } from '@/componentes/Formularios';
import { clienteNavegador } from '@/lib/supabase/navegador';

export function NuevaPermuta({
  misTurnos,
  susTurnos,
  mioInicial,
}: {
  misTurnos: OpcionTurno[];
  susTurnos: Array<{ persona: string; turnos: OpcionTurno[] }>;
  mioInicial: string;
}) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  if (!misTurnos.length)
    return (
      <EmptyState icon={<ArrowLeftRight />} title="No tienes turnos publicados por delante">
        Las permutas se proponen sobre turnos ya publicados.
      </EmptyState>
    );
  return (
    <FormPermuta
      misTurnos={misTurnos}
      susTurnos={susTurnos}
      mioInicial={mioInicial}
      enviando={enviando}
      errorServidor={error || undefined}
      onCancelar={() => router.back()}
      onEnviar={async ({ mio, suyo, mensaje }) => {
        setEnviando(true);
        setError('');
        const { error: err } = await clienteNavegador().rpc('proponer_permuta', { p_mi_turno: mio, p_su_turno: suyo, p_mensaje: mensaje || null });
        setEnviando(false);
        if (err) {
          setError(err.message);
          return;
        }
        router.push('/solicitudes?enviada=1');
      }}
    />
  );
}
