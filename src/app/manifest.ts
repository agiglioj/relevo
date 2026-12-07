import type { MetadataRoute } from 'next';

// La app instalable (PWA): en la pantalla de inicio abre Mi horario, sin barra del navegador.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Relevo, turnos y guardias',
    short_name: 'Relevo',
    description: 'Los turnos y las guardias de tu unidad: tu horario, el cuadrante y los cambios con tus compañeros.',
    lang: 'es-ES',
    start_url: '/mi-horario',
    scope: '/',
    display: 'standalone',
    background_color: '#F4F6FA',
    theme_color: '#2B4A80',
    icons: [
      { src: '/icono-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icono-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icono-enmascarable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
