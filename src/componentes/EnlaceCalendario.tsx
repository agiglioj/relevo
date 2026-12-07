'use client';

import { useEffect, useId, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { Banner } from './Banner';
import { Button } from './Button';
import { Switch } from './Controls';
import { TextField } from './Field';
import s from './EnlaceCalendario.module.css';

/**
 * Calendario suscrito (S09): el enlace privado para ver los turnos en el calendario del móvil.
 * Desactivarlo corta la suscripción; crear uno nuevo invalida el anterior.
 */
export function EnlaceCalendario({
  url,
  activoInicial = true,
  onActivo,
  onRegenerar,
}: {
  url: string;
  activoInicial?: boolean;
  onActivo?: (activo: boolean) => void;
  onRegenerar?: () => void;
}) {
  const id = useId();
  const [activo, setActivo] = useState(activoInicial);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    if (!copiado) return;
    const t = window.setTimeout(() => setCopiado(false), 2500);
    return () => window.clearTimeout(t);
  }, [copiado]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <section className={s.tarjeta} aria-labelledby={id}>
      <h3 id={id} className={s.titulo}>
        Tus turnos en el calendario del móvil
      </h3>
      <p className={s.texto}>
        Añade este enlace a Google Calendar, al Calendario de Apple o a Outlook. Se actualiza solo, con un retraso que depende de cada app.
      </p>
      {activo ? (
        <>
          <div className={s.fila}>
            <TextField label="Enlace privado" value={url} readOnly className={s.campo} />
            <Button variant="secondary" icon={copiado ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />} onClick={copiar} className={s.copiar}>
              {copiado ? 'Copiado' : 'Copiar enlace'}
            </Button>
          </div>
          <span className="sr-only" role="status">
            {copiado ? 'Enlace copiado' : ''}
          </span>
        </>
      ) : (
        <Banner tone="warning" title="El enlace está desactivado">
          Tu calendario ya no recibe cambios. Actívalo para volver a verlos.
        </Banner>
      )}
      <Switch
        label="Enlace activo"
        description="Quien tenga el enlace ve tus turnos. Si lo compartiste sin querer, crea uno nuevo."
        checked={activo}
        onCheckedChange={(v) => {
          setActivo(v);
          onActivo?.(v);
        }}
      />
      {activo ? (
        <div className={s.regenerar}>
          <Button variant="ghost" icon={<RefreshCw aria-hidden="true" />} onClick={onRegenerar}>
            Crear un enlace nuevo
          </Button>
          <span className={s.nota}>El anterior deja de funcionar.</span>
        </div>
      ) : null}
    </section>
  );
}
