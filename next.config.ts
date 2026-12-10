import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // El generador de la propuesta usa HiGHS compilado a WebAssembly: se carga con el require de
  // Node, sin empaquetar, y su .wasm se lee del disco, así que va con la función que lo usa.
  serverExternalPackages: ['highs'],
  outputFileTracingIncludes: {
    '/api/sugerencia': ['./node_modules/highs/build/highs.wasm'],
  },
};

export default config;
