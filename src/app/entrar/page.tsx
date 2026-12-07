import type { Metadata } from 'next';
import { Entrar } from './Entrar';

export const metadata: Metadata = { title: 'Entrar · Relevo' };

export default async function PaginaEntrar({ searchParams }: { searchParams: Promise<{ volver?: string; error?: string }> }) {
  const { volver, error } = await searchParams;
  const destino = volver && volver.startsWith('/') && !volver.startsWith('//') ? volver : '/';
  return <Entrar volver={destino} error={error === 'enlace' ? 'El enlace no vale o ya caducó. Pide un código nuevo.' : undefined} />;
}
