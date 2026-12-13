import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'nn-tienda', template: '%s · nn-tienda' },
  description: 'Punto de venta: inventario, ventas, cuentas y cierre de caja.',
  icons: { icon: '/icono.svg' },
  robots: { index: false, follow: false }, // es un sistema privado: que Google no lo muestre
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1f6f5c',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
