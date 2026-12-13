import type { FilaFactura, OrigenFactura } from '@/lib/facturas/tipos';

/** Producto del inventario, como lo necesita la pantalla de compras. */
export type ProductoCompra = {
  id: number;
  nombre: string;
  unidadMedida: 'UND' | 'KG' | 'LB' | 'L';
  nombreEmpaque: string;
  unidadesPorCaja: number | null;
  stock: number;        // milésimas
  costoUnidad: number;  // centavos
  precioUnidad: number | null;
};

/** Un renglón de la factura con el producto que se le encontró. */
export type RenglonRevision = {
  fila: FilaFactura;
  producto: ProductoCompra | null;
  /** El código de la factura es el del empaque: la cantidad viene en empaques */
  porEmpaque: boolean;
  opciones: ProductoCompra[];
};

/** Lo que manda la pantalla para guardar la compra (dinero en centavos, cantidades en milésimas). */
export type RenglonCompra = {
  descripcion: string;
  accion: 'sumar' | 'crear';
  productoId: number | null;
  enEmpaques: boolean;
  cantidad: number;
  costo: number;            // por unidad o por empaque, según enEmpaques
  actualizarCosto: boolean;
  lote: string;
  vencimiento: string;      // AAAA-MM-DD o ''
  nuevo: {
    nombre: string;
    codigoBarras: string;
    precioUnidad: number;   // centavos (0 si no se vende suelto)
    vendePorUnidad: boolean;
    unidadesPorEmpaque: number | null;
    nombreEmpaque: string;
    precioEmpaque: number;  // centavos (0 si no tiene empaque)
    categoriaId: number | null;
  } | null;
};

export type DatosCompra = {
  proveedor: string;
  numeroFactura: string;
  fechaFactura: string;
  origen: OrigenFactura;
  renglones: RenglonCompra[];
};
