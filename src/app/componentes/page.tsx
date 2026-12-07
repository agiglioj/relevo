import type { Metadata } from 'next';
import { Galeria, type Tema } from './Galeria';

export const metadata: Metadata = {
  title: 'Piezas · Relevo',
  robots: { index: false, follow: false },
};

export default async function PaginaPiezas({ searchParams }: { searchParams: Promise<{ tema?: string }> }) {
  const { tema } = await searchParams;
  const inicial: Tema = tema === 'oscuro' || tema === 'claro' ? tema : 'sistema';
  return <Galeria temaInicial={inicial} />;
}
