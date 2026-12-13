import { cajasYSueltas, centavosATexto, milesimasATexto, type UnidadMedida } from '@/lib/numeros';
import type { Producto } from '@/lib/productos';

/** Convierte un producto guardado en los textos que muestra el formulario. */
export function valoresFormulario(p: Producto | null): Record<string, string> {
  if (!p) return { unidadMedida: 'UND', vendePorUnidad: 'on', nombreEmpaque: 'caja', umbral: '5' };
  const conEmpaque = !!p.unidadesPorCaja;
  const v: Record<string, string> = {
    id: String(p.id),
    nombre: p.nombre,
    categoriaId: p.categoriaId ? String(p.categoriaId) : '',
    unidadMedida: p.unidadMedida as UnidadMedida,
    codigoBarras: p.codigoBarras ?? '',
    vendePorUnidad: p.vendePorUnidad ? 'on' : '',
    precioUnidad: p.precioUnidad !== null ? sinCeros(centavosATexto(p.precioUnidad)) : '',
    tieneEmpaque: conEmpaque ? 'on' : '',
    nombreEmpaque: p.nombreEmpaque,
    unidadesPorCaja: p.unidadesPorCaja ? String(p.unidadesPorCaja) : '',
    precioCaja: p.precioCaja !== null ? sinCeros(centavosATexto(p.precioCaja)) : '',
    codigoBarrasCaja: p.codigoBarrasCaja ?? '',
    costo: sinCeros(centavosATexto(p.costoUnidad)),
    costoEs: 'unidad',
    umbral: sinCeros(milesimasATexto(p.umbral)),
    descripcion: p.descripcion ?? '',
  };
  if (conEmpaque) {
    const { cajas, sueltas } = cajasYSueltas(p.stock, p.unidadesPorCaja!);
    v.stockCajas = String(cajas);
    v.stockSueltas = String(sueltas);
  } else {
    v.stock = sinCeros(milesimasATexto(p.stock));
  }
  return v;
}

/** "1800.00" -> "1800", "2.500" -> "2,5" */
function sinCeros(t: string): string {
  return t.includes('.') ? t.replace(/\.?0+$/, '').replace('.', ',') : t;
}
