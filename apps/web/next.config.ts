import type { NextConfig } from 'next';

// El navegador habla solo con este servidor; /api/v1 se reenvía a la API.
// Así la cookie del refresh token es del mismo origen y no hace falta CORS.
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3000';

const config: NextConfig = {
  // El indicador de desarrollo de Next tapaba el botón de cerrar sesión.
  devIndicators: false,
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${API_ORIGIN}/api/v1/:path*` }];
  },
};

export default config;
