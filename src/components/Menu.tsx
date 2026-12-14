'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

type Item = { href: string; texto: string; icono: React.ReactNode; soloAdmin?: boolean; clase?: string };
type Grupo = { titulo: string; items: Item[] };

// Íconos sencillos (SVG en línea, sin librerías)
const i = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

// Ordenado por secciones. En el celular solo se ven Inicio, Productos, Vender, Cuentas y Más (abajo).
const GRUPOS: Grupo[] = [
  {
    titulo: 'Todos los días',
    items: [
      { href: '/', texto: 'Inicio', clase: 'm-inicio', icono: i('M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z') },
      { href: '/vender', texto: 'Vender', clase: 'm-vender', icono: i('M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 8H6M10 21h.01M17 21h.01') },
      { href: '/productos', texto: 'Productos', clase: 'm-productos', icono: i('M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8') },
      { href: '/cuentas', texto: 'Cuentas', clase: 'm-cuentas', icono: i('M6 2h9l5 5v15H6zM14 2v6h6M9 13h6M9 17h6') },
    ],
  },
  {
    titulo: 'Inventario',
    items: [
      { href: '/compras', texto: 'Compras', icono: i('M3 7h13v10H3zM16 10h4l1 3v4h-5M7 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'), soloAdmin: true, clase: 'solo-pc' },
      { href: '/vencimientos', texto: 'Vencimientos', icono: i('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2'), clase: 'solo-pc' },
      { href: '/categorias', texto: 'Categorías', icono: i('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'), soloAdmin: true, clase: 'solo-pc' },
    ],
  },
  {
    titulo: 'Reportes',
    items: [
      { href: '/cierre', texto: 'Cierre de caja', icono: i('M4 6h16v12H4zM4 10h16M8 15h2'), soloAdmin: true, clase: 'solo-pc' },
      { href: '/auditoria', texto: 'Auditoría', icono: i('M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9'), soloAdmin: true, clase: 'solo-pc' },
    ],
  },
  {
    titulo: 'Administración',
    items: [
      { href: '/usuarios', texto: 'Usuarios', icono: i('M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'), soloAdmin: true, clase: 'solo-pc' },
      { href: '/ajustes', texto: 'Datos de la tienda', icono: i('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 10h.1a2 2 0 1 1 0 4H21a1.7 1.7 0 0 0-1.6 1z'), soloAdmin: true, clase: 'solo-pc' },
      { href: '/mi-cuenta', texto: 'Mi cuenta', icono: i('M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z'), clase: 'solo-pc' },
      { href: '/mas', texto: 'Más', icono: i('M4 6h16M4 12h16M4 18h16'), clase: 'solo-movil' },
    ],
  },
];

export function Menu({ esAdmin }: { esAdmin: boolean }) {
  const ruta = usePathname();
  const activo = (href: string) => (href === '/' ? ruta === '/' : ruta.startsWith(href));
  return (
    <nav className="menu no-imprimir" aria-label="Menú principal">
      {GRUPOS.map((g) => {
        const visibles = g.items.filter((it) => !it.soloAdmin || esAdmin);
        if (visibles.length === 0) return null;
        return (
          <div key={g.titulo} className="menu-grupo" role="group" aria-label={g.titulo}>
            <span className="menu-titulo" aria-hidden="true">{g.titulo}</span>
            {visibles.map((it) => (
              <Link key={it.href} href={it.href} className={it.clase} aria-current={activo(it.href) ? 'page' : undefined}>
                {it.icono}
                <span>{it.texto}</span>
              </Link>
            ))}
          </div>
        );
      })}
    </nav>
  );
}
