import type { FilaFactura, OrigenFactura } from '@/lib/facturas/tipos';

/** Producto del inventario, como lo necesita la pantalla de compras. */
export type ProductoCompra = {
  id: number;
  nombre: string;
  /** Código de barras que ya tiene el producto (no se cambia desde la compra) */
  codigoBarras: string | null;
  unidadMedida: 'UND' | 'KG' | 'LB' | 'L';
  nombreEmpaque: string;
  unidadesPorCaja: number | null;
  stock: number;        // milésimas
  costoUnidad: number;  // centavos
  precioUnidad: number | null;   // centavos
  vendePorUnidad: boolean;
  precioCaja: number | null;     // centavos
  /** % de ganancia guardado en el producto (null si no tiene) */
  margen: number | null;
};

/** Un renglón de la factura con el producto que se le encontró. */
export type RenglonRevision = {
  fila: FilaFactura;
  producto: ProductoCompra | null;
  /** El código de la factura es el del empaque: la cantidad viene en empaques */
  porEmpaque: boolean;
  /** Se encontró por el código de barras: seguro que ya está en el inventario */
  exacto: boolean;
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
  /** % de ganancia sobre el costo (queda guardado en el producto) */
  ganancia: number | null;
  /** Producto que ya existe: cambiarle el precio de venta a los de abajo */
  actualizarPrecio: boolean;
  precioUnidad: number;     // centavos (0 = no cambiar)
  precioEmpaque: number;    // centavos (0 = no cambiar)
  lote: string;
  vencimiento: string;      // AAAA-MM-DD o ''
  /** Producto que ya existe: nombre nuevo, como viene en la factura ('' = dejar el nombre) */
  nombreNuevo: string;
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
