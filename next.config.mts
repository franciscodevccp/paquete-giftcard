import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Salida autónoma para la imagen de Docker (docs/07-arquitectura-y-stack.md, «Despliegue»).
  output: 'standalone',
};

export default nextConfig;
