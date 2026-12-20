import type { NextConfig } from 'next';

const esDesarrollo = process.env.NODE_ENV !== 'production';

// Cabeceras de seguridad para todas las páginas.
// CSP: solo se cargan scripts, estilos e imágenes de este mismo sitio.
const csp = [
  "default-src 'self'",
  // 'wasm-unsafe-eval': para leer fotos de facturas en el navegador (tesseract.js, servido desde este sitio)
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${esDesarrollo ? " 'unsafe-eval'" : ''}`,
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  poweredByHeader: false, // no anunciar qué tecnología usa el servidor
  serverExternalPackages: ['pg'],
  experimental: {
    // Las fotos llegan ya achicadas (unos 50 KB), pero se deja margen por si el navegador no pudo
    // achicarla: así el servidor alcanza a responder con un mensaje claro. Vercel acepta hasta 4,5 MB.
    serverActions: { bodySizeLimit: '4mb' },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // La cámara solo se permite en este sitio (para escanear códigos de barras)
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
    ];
  },
};

export default nextConfig;
