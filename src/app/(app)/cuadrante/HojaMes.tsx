'use client';

import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { EmptyState } from '@/componentes/Banner';
import { PlanillaMes } from '@/componentes/Planilla';
import type { MesCalendario, TipoCalendario } from '@/lib/planilla';

/** La hoja del mes con sus dos salidas: el Excel (ruta /api/planilla) y la impresión del navegador. */
export function HojaMes({
  mes,
  tipos,
  unidad,
  generado,
  descarga,
  vacio,
  gestiona,
  onElegirTurno,
}: {
  mes: MesCalendario;
  tipos: TipoCalendario[];
  unidad: string;
  generado: string;
  descarga: string;
  vacio: boolean;
  gestiona: boolean;
  /** Quien gestiona abre cada turno tocándolo. */
  onElegirTurno?: (id: string) => void;
}) {
  const [descargando, setDescargando] = useState(false);
  if (vacio)
    return (
      <EmptyState icon={<CalendarDays />} title="No hay turnos este mes">
        {gestiona ? 'Importa la planilla de la unidad para empezar.' : 'Cuando se publique el cuadrante, sale aquí.'}
      </EmptyState>
    );
  return (
    <PlanillaMes
      mes={mes}
      tipos={tipos}
      unidad={unidad}
      generado={generado}
      descargando={descargando}
      onElegirTurno={onElegirTurno}
      onDescargar={() => {
        setDescargando(true);
        window.location.href = descarga;
        window.setTimeout(() => setDescargando(false), 2500);
      }}
    />
  );
}
