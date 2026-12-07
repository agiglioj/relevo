import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { claveMes, mesSiguiente, nombreMes } from '@/lib/fechas';
import s from './app.module.css';

/** El mes que se ve y los enlaces al anterior y al siguiente (?mes=AAAA-MM). */
export function NavMes({ ruta, anio, mes, extra }: { ruta: string; anio: number; mes: number; extra?: React.ReactNode }) {
  const antes = mesSiguiente(anio, mes, -1);
  const despues = mesSiguiente(anio, mes, 1);
  return (
    <div className={`${s.navMes} no-imprimir`}>
      <h2>{nombreMes(anio, mes).replace(/^./, (c) => c.toLocaleUpperCase('es-ES'))}</h2>
      <div className={s.navMesBotones}>
        {extra}
        <Link className={s.botonEnlace} href={`${ruta}?mes=${claveMes(antes.anio, antes.mes)}`} aria-label={`Ir a ${nombreMes(antes.anio, antes.mes)}`}>
          <ChevronLeft aria-hidden="true" />
        </Link>
        <Link className={s.botonEnlace} href={`${ruta}?mes=${claveMes(despues.anio, despues.mes)}`} aria-label={`Ir a ${nombreMes(despues.anio, despues.mes)}`}>
          <ChevronRight aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
