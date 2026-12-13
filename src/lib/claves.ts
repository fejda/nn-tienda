import 'server-only';
import bcrypt from 'bcryptjs';

/** Costo de bcrypt: 12 es lento a propósito (dificulta adivinar claves robadas) pero rápido para una persona. */
export const COSTO_BCRYPT = 12;

export function claveValida(clave: string): string | null {
  if (clave.length < 8) return 'La contraseña debe tener al menos 8 caracteres';
  if (clave.length > 72) return 'La contraseña es demasiado larga (máximo 72 caracteres)';
  if (!/[A-Za-zÁÉÍÓÚáéíóúÑñ]/.test(clave) || !/\d/.test(clave)) return 'Usa letras y al menos un número';
  return null;
}

export const cifrarClave = (clave: string) => bcrypt.hash(clave, COSTO_BCRYPT);
export const compararClave = (clave: string, hash: string) => bcrypt.compare(clave, hash);
