import { cajasYSueltas, centavosATexto, milesimasATexto, type UnidadMedida } from '@/lib/numeros';
import type { Producto } from '@/lib/productos';
import { urlImagen } from '@/lib/imagenes';
import { textoMargen } from '@/lib/ganancia';

/** Convierte un producto guardado en los textos que muestra el formulario. */
export function valoresFormulario(p: Producto | null): Record<string, string> {
  // El aviso de pocas unidades queda vacío: si no se escribe, se usa 5 (o lo que haya, si hay menos)
  if (!p) return { unidadMedida: 'UND', vendePorUnidad: 'on', nombreEmpaque: 'caja', umbral: '' };
  const conEmpaque = !!p.unidadesPorCaja;
  const v: Record<string, string> = {
    id: String(p.id),
    nombre: p.nombre,
    categoriaId: p.categoriaId ? String(p.categoriaId) : '',
    unidadMedida: p.unidadMedida as UnidadMedida,
    codigoBarras: p.codigoBarras ?? '',
    sku: p.sku ?? '',
    vendePorUnidad: p.vendePorUnidad ? 'on' : '',
    precioUnidad: p.precioUnidad !== null ? sinCeros(centavosATexto(p.precioUnidad)) : '',
    tieneEmpaque: conEmpaque ? 'on' : '',
    nombreEmpaque: p.nombreEmpaque,
    unidadesPorCaja: p.unidadesPorCaja ? String(p.unidadesPorCaja) : '',
    precioCaja: p.precioCaja !== null ? sinCeros(centavosATexto(p.precioCaja)) : '',
    codigoBarrasCaja: p.codigoBarrasCaja ?? '',
    costo: sinCeros(centavosATexto(p.costoUnidad)),
    costoEs: 'unidad',
    margen: textoMargen(p.margen),
    umbral: sinCeros(milesimasATexto(p.umbral)),
    descripcion: p.descripcion ?? '',
    imagenUrl: urlImagen(p) ?? '',
    laboratorio: p.laboratorio ?? '',
    registroSanitario: p.registroSanitario ?? '',
    principioActivo: p.principioActivo ?? '',
    formaFarmaceutica: p.formaFarmaceutica ?? '',
    cum: p.cum ?? '',
    requiereFormula: p.requiereFormula ? 'on' : '',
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
