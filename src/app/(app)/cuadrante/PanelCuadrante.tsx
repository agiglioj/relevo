'use client';

// El calendario del mes y, para quien gestiona, la hoja de cada turno: se abre tocándolo en el
// calendario o desde la lista del día. Al terminar, un aviso breve dice qué cambió.

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Toast, ToastProvider, ToastViewport } from '@/componentes/Toast';
import type { MesCalendario, TipoCalendario } from '@/lib/planilla';
import { CambiosDirectos } from './CambiosDirectos';
import { HojaMes } from './HojaMes';
import { HojaTurno, type TurnoCambio } from './HojaTurno';
import type { TipoParaAnadir } from './AnadirTurno';

export interface DatosCambios {
  turnos: TurnoCambio[];
  personas: Array<{ id: string; nombre: string }>;
  /** Día que abre la lista: hoy si cae en el mes, si no el primero. */
  dia: string;
  zona: string;
  nodo: string;
  estamento: string;
  desde: string;
  hasta: string;
  /** La hora de la página (ms). */
  ahora: number;
  /** Los tipos de turno de la unidad, para añadir uno que no está en la cobertura. */
  tipos: TipoParaAnadir[];
}

export function PanelCuadrante({
  mes,
  tipos,
  unidad,
  generado,
  descarga,
  vacio,
  gestiona,
  cambios,
}: {
  mes: MesCalendario;
  tipos: TipoCalendario[];
  unidad: string;
  generado: string;
  descarga: string;
  vacio: boolean;
  gestiona: boolean;
  /** Solo para quien gestiona. */
  cambios: DatosCambios | null;
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState<TurnoCambio | null>(null);
  const [hecho, setHecho] = useState('');
  const porId = useMemo(() => new Map((cambios?.turnos ?? []).map((t) => [t.puesto, t])), [cambios]);

  return (
    <ToastProvider>
      <HojaMes
        mes={mes}
        tipos={tipos}
        unidad={unidad}
        generado={generado}
        descarga={descarga}
        vacio={vacio}
        gestiona={gestiona}
        onElegirTurno={
          cambios
            ? (id) => {
                const t = porId.get(id);
                if (t) setAbierto(t);
              }
            : undefined
        }
      />
      {cambios ? (
        <>
          <CambiosDirectos
            turnos={cambios.turnos}
            personas={cambios.personas}
            diaInicial={cambios.dia}
            desde={cambios.desde}
            hasta={cambios.hasta}
            tipos={cambios.tipos}
            nodo={cambios.nodo}
            estamento={cambios.estamento}
            onAbrir={setAbierto}
            onHecho={(m) => {
              setHecho(m);
              router.refresh();
            }}
          />
          <HojaTurno
            turno={abierto}
            turnos={cambios.turnos}
            personas={cambios.personas}
            zona={cambios.zona}
            nodo={cambios.nodo}
            estamento={cambios.estamento}
            ahora={cambios.ahora}
            onCerrar={() => setAbierto(null)}
            onHecho={(m) => {
              setAbierto(null);
              setHecho(m);
              router.refresh();
            }}
          />
        </>
      ) : null}
      <Toast tone="success" title={hecho} open={hecho !== ''} onOpenChange={(v) => !v && setHecho('')} />
      <ToastViewport />
    </ToastProvider>
  );
}
