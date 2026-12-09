import type { Metadata } from 'next';
import { Banner } from '@/componentes/Banner';
import { exigirUnidad } from '@/lib/datos';
import { Importador } from './Importador';
import s from '../../app.module.css';
import { Barra } from '../../Barra';

export const metadata: Metadata = { title: 'Importar planilla · Relevo' };

export default async function Importar() {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  return (
    <>
      <Barra title="Importar planilla" />
      <main className={s.contenido}>
        {ctx.gestiona ? (
          <Importador nodo={u.nodoId} estamento={u.estamentoId} unidad={u.nombre} />
        ) : (
          <Banner tone="info" title="Solo quien gestiona el cuadrante">
            La planilla la importa el jefe de la unidad o quien coordina el cuadrante.
          </Banner>
        )}
      </main>
    </>
  );
}
