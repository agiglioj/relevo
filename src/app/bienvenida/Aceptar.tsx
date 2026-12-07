'use client';

import { useState } from 'react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { clienteNavegador } from '@/lib/supabase/navegador';

export function Aceptar({ entidadId, personaId }: { entidadId: string; personaId: string }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  async function aceptar() {
    setOcupado(true);
    const { error: err } = await clienteNavegador()
      .from('consentimientos')
      .insert({ entidad_id: entidadId, persona_id: personaId, documento: 'privacidad-2026-12' });
    if (err) {
      setOcupado(false);
      setError('No se pudo guardar. Vuelve a intentarlo.');
      return;
    }
    window.location.assign('/mi-horario');
  }
  return (
    <>
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      <Button variant="primary" block loading={ocupado} onClick={aceptar}>
        Entendido, entrar
      </Button>
    </>
  );
}
