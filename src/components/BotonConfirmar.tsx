'use client';

import type { ReactNode } from 'react';

/** Botón de enviar que primero pregunta "¿seguro?". */
export function BotonConfirmar({ pregunta, className, children }: { pregunta: string; className?: string; children: ReactNode }) {
  return (
    <button type="submit" className={className} onClick={(e) => { if (!window.confirm(pregunta)) e.preventDefault(); }}>
      {children}
    </button>
  );
}
