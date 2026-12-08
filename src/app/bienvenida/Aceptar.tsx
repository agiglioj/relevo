'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { DOCUMENTO_PRIVACIDAD } from '@/lib/consentimiento';
import { clienteNavegador } from '@/lib/supabase/navegador';

export function Aceptar({ entidadId, personaId }: { entidadId: string; personaId: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  async function aceptar() {
    setOcupado(true);
    const { error: err } = await clienteNavegador()
      .from('consentimientos')
      .insert({ entidad_id: entidadId, persona_id: personaId, documento: DOCUMENTO_PRIVACIDAD });
    if (err) {
      setOcupado(false);
      setError('No se pudo guardar. Vuelve a intentarlo.');
      return;
    }
    router.replace('/mi-horario');
    router.refresh();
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
