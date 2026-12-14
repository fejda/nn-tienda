/**
 * Lectura de números escritos en los formularios, con mensajes que dicen
 * exactamente qué está mal. Acepta "1800", "1.800" (punto de miles) o "1800,50" (coma decimal).
 */

export type Lectura<T> = { ok: true; valor: T } | { ok: false; error: string };
const bien = <T>(valor: T): Lectura<T> => ({ ok: true, valor });
const mal = (error: string): Lectura<never> => ({ ok: false, error });

/** Texto escrito -> número, o NaN si no se entiende. */
export function aNumero(texto: string): number {
  let t = texto.trim().replace(/\s|\$/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
  t = t.replace(',', '.');
  return t === '' || !/^-?\d*\.?\d+$/.test(t) ? NaN : Number(t);
}

/** "el precio por unidad" -> "El precio por unidad" */
export function mayuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Para citar lo que escribió la persona sin que un texto larguísimo dañe el mensaje. */
export function citar(t: string): string {
  const limpio = t.trim();
  return limpio.length > 20 ? `${limpio.slice(0, 20)}…` : limpio;
}

/**
 * Dinero en pesos -> centavos.
 * `campo` va en minúscula y con artículo: "el precio por unidad".
 */
export function leerDinero(
  texto: string,
  campo: string,
  opciones: { siVacio?: number; mayorQueCero?: boolean } = {},
): Lectura<number> {
  const t = texto.trim();
  if (t === '') {
    return opciones.siVacio !== undefined ? bien(opciones.siVacio) : mal(`Escribe ${campo}.`);
  }
  const n = aNumero(t);
  if (!Number.isFinite(n)) {
    return mal(`"${citar(t)}" no es un valor válido para ${campo}. Escribe solo cifras, por ejemplo 1800 o 1.800.`);
  }
  if (n < 0) return mal(`${mayuscula(campo)} no puede ser negativo.`);
  if (opciones.mayorQueCero && n === 0) return mal(`${mayuscula(campo)} no puede ser 0.`);
  if (n > 1_000_000_000) return mal(`${mayuscula(campo)} es demasiado alto (máximo $ 1.000.000.000).`);
  return bien(Math.round(n * 100));
}

/**
 * Cantidad -> milésimas (1 unidad = 1000).
 * `entero`: para productos que se cuentan por pieza no se aceptan decimales.
 */
export function leerCantidad(
  texto: string,
  campo: string,
  opciones: { entero: boolean; siVacio?: number },
): Lectura<number> {
  const t = texto.trim();
  if (t === '') {
    return opciones.siVacio !== undefined ? bien(opciones.siVacio) : mal(`Escribe ${campo}.`);
  }
  const n = aNumero(t);
  if (!Number.isFinite(n)) return mal(`"${citar(t)}" no es un número. Escribe solo cifras en ${campo}.`);
  if (n < 0) return mal(`No se aceptan números negativos en ${campo}.`);
  if (opciones.entero && !Number.isInteger(n)) {
    return mal(`Escribe ${campo} en números enteros, sin coma; escribiste ${citar(t)}.`);
  }
  if (n > 9_999_999) return mal(`El número en ${campo} es demasiado grande (máximo 9.999.999).`);
  return bien(Math.round(n * 1000));
}

/** Nombre de cada campo tal como se ve en el formulario, para el resumen de errores. */
export const ETIQUETAS: Record<string, string> = {
  nombre: 'Nombre',
  margen: 'Ganancia (%)',
  categoriaNueva: 'Nueva categoría',
  unidadMedida: 'Se mide en',
  codigoBarras: 'Código de barras',
  descripcion: 'Notas',
  imagen: 'Foto',
  vendePorUnidad: 'Cómo se vende',
  precioUnidad: 'Precio por unidad',
  nombreEmpaque: 'Nombre del empaque',
  unidadesPorCaja: 'Unidades por empaque',
  precioCaja: 'Precio del empaque',
  codigoBarrasCaja: 'Código del empaque',
  costo: 'Costo',
  stockCajas: 'Empaques cerrados',
  stockSueltas: 'Unidades sueltas',
  stock: 'Cantidad disponible',
  vencimiento: 'Fecha de vencimiento',
  umbral: 'Avisarme cuando queden',
};

function enLista(nombres: string[]): string {
  return nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`;
}

/**
 * "No se guardó. Revisa: Precio por unidad y Avisarme cuando queden."
 * Si hay un problema con un código de barras (por ejemplo, repetido), ese aviso va primero y completo.
 */
export function resumenErrores(errores: Record<string, string>): string {
  const codigos = ['codigoBarras', 'codigoBarrasCaja'].filter((c) => errores[c]);
  const resto = [...new Set(Object.keys(errores).filter((c) => !codigos.includes(c)).map((c) => ETIQUETAS[c] ?? c))];
  if (codigos.length) {
    const primero = `No se guardó. ${codigos.map((c) => errores[c]).join(' ')}`;
    return resto.length ? `${primero} También revisa: ${enLista(resto)}.` : primero;
  }
  if (resto.length === 0) return '';
  return `No se guardó. Revisa: ${enLista(resto)}.`;
}
