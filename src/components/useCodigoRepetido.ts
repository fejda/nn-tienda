'use client';

import { useEffect, useState } from 'react';
import { revisarCodigoBarras } from '@/app/(app)/productos/revisar-codigo';

/**
 * Avisa en cuanto se escribe o escanea un código de barras que ya tiene otro producto.
 * Devuelve el aviso (o null) para el valor actual de la casilla.
 */
export function useCodigoRepetido(codigo: string, idActual: number | null = null): string | null {
  const [aviso, setAviso] = useState<{ codigo: string; texto: string | null } | null>(null);
  const limpio = codigo.trim();

  useEffect(() => {
    if (!limpio) return;
    let vigente = true;
    const t = setTimeout(() => {
      revisarCodigoBarras(limpio, idActual)
        .then((texto) => { if (vigente) setAviso({ codigo: limpio, texto }); })
        .catch(() => { /* sin conexión: se revisa al guardar */ });
    }, 350);
    return () => { vigente = false; clearTimeout(t); };
  }, [limpio, idActual]);

  return limpio && aviso?.codigo === limpio ? aviso.texto : null;
}
