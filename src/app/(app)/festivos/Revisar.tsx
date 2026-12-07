'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/componentes/Button';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export function Revisar({ id, estado }: { id: string; estado: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState('');
  async function poner(nuevo: 'confirmado' | 'descartado') {
    setOcupado(nuevo);
    await clienteNavegador().from('festivos').update({ estado: nuevo }).eq('id', id);
    setOcupado('');
    router.refresh();
  }
  return (
    <div className={s.acciones}>
      {estado !== 'confirmado' ? (
        <Button size="sm" variant="primary" loading={ocupado === 'confirmado'} onClick={() => poner('confirmado')}>
          Confirmar
        </Button>
      ) : null}
      {estado !== 'descartado' ? (
        <Button size="sm" loading={ocupado === 'descartado'} onClick={() => poner('descartado')}>
          No se aplica
        </Button>
      ) : null}
    </div>
  );
}
