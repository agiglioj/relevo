'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarPlus } from 'lucide-react';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { EnlaceCalendario } from '@/componentes/EnlaceCalendario';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export function Suscripcion({ activos }: { activos: Array<{ id: string; creado: string; usado: string | null }> }) {
  const router = useRouter();
  const [url, setUrl] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const sb = clienteNavegador();

  async function revocar(ids: string[]) {
    if (!ids.length) return true;
    const { error: err } = await sb.from('calendarios').update({ revocado_en: new Date().toISOString() }).in('id', ids);
    return !err;
  }

  async function crear() {
    setOcupado(true);
    setError('');
    if (!(await revocar(activos.map((a) => a.id)))) {
      setOcupado(false);
      setError('No se pudo desactivar el enlace anterior.');
      return;
    }
    const { data, error: err } = await sb.rpc('crear_calendario', { p_incluir_externos: false });
    setOcupado(false);
    if (err || !data) {
      setError('No se pudo crear el enlace. Vuelve a intentarlo.');
      return;
    }
    setUrl(`${window.location.origin}/api/calendario/${data}.ics`);
    router.refresh();
  }

  if (url)
    return (
      <>
        <EnlaceCalendario
          url={url}
          onActivo={async (activo) => {
            if (!activo) {
              const { data } = await sb.from('calendarios').select('id').is('revocado_en', null);
              await revocar((data ?? []).map((c) => c.id));
              setUrl('');
              router.refresh();
            }
          }}
          onRegenerar={crear}
        />
        <Banner tone="info" title="Cópialo ahora">
          Por seguridad, el enlace se enseña solo esta vez. Si lo pierdes, crea otro: el anterior deja de funcionar.
        </Banner>
      </>
    );
  return (
    <section className={s.seccion}>
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      {activos.length ? (
        <Banner tone="info" title="Ya tienes un enlace activo">
          Lo creaste {activos[0].creado.toLocaleLowerCase('es-ES')}
          {activos[0].usado ? ` y tu calendario lo leyó por última vez ${activos[0].usado.toLocaleLowerCase('es-ES')}` : ''}. Si lo perdiste, crea uno nuevo: el anterior deja de funcionar.
        </Banner>
      ) : null}
      <div className={s.acciones}>
        <Button variant="primary" icon={<CalendarPlus aria-hidden="true" />} loading={ocupado} onClick={crear}>
          {activos.length ? 'Crear un enlace nuevo' : 'Crear mi enlace'}
        </Button>
      </div>
      <ul className={s.avisosCobertura}>
        <li>En el iPhone: Ajustes, Calendario, Cuentas, Añadir cuenta, Otra, Añadir calendario suscrito, y pegas el enlace.</li>
        <li>En Google Calendar (desde el ordenador): Otros calendarios, el signo más, Desde URL, y pegas el enlace.</li>
        <li>En Outlook: Añadir calendario, Suscribirse desde la web.</li>
      </ul>
    </section>
  );
}
