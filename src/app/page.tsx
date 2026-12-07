import { redirect } from 'next/navigation';

// La portada lleva a mi horario; sin sesión, proxy.ts manda antes a /entrar.
export default function Inicio() {
  redirect('/mi-horario');
}
