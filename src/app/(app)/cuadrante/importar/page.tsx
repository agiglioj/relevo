import type { Metadata } from 'next';
import { AppBar } from '@/componentes/AppBar';
import { Banner } from '@/componentes/Banner';
import { exigirUnidad, textoUnidad } from '@/lib/datos';
import { Importador } from './Importador';
import s from '../../app.module.css';

export const metadata: Metadata = { title: 'Importar planilla · Relevo' };

export default async function Importar() {
  const ctx = await exigirUnidad();
  const u = ctx.unidad;
  return (
    <>
      <AppBar title="Importar planilla" subtitle={textoUnidad(u)} />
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
