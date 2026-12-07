import { redirect } from 'next/navigation';

// Enlace viejo de los avisos: las ausencias viven en /ausencias.
export default function MisAusencias() {
  redirect('/ausencias');
}
