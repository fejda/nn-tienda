'use client';

import { useEffect } from 'react';

/** Abre el diálogo de impresión apenas carga la página (una sola vez). */
export function ImprimirAlAbrir() {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, []);
  return null;
}
