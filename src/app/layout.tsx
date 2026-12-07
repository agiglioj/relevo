import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/inter';
import '@/estilos/tokens.css';
import '@/estilos/base.css';

export const metadata: Metadata = {
  title: 'Relevo',
  description: 'Turnos y guardias',
  applicationName: 'Relevo',
  appleWebApp: { capable: true, title: 'Relevo', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

// Los colores de la barra del navegador repiten color.bg de tokens.json (claro y oscuro):
// la etiqueta meta no puede leer variables de CSS.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F4F6FA' },
    { media: '(prefers-color-scheme: dark)', color: '#0D1220' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-ES">
      <body>{children}</body>
    </html>
  );
}
