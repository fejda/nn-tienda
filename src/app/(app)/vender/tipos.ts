/** Lo que la pantalla de venta conoce de un producto (sin el costo: el cajero no lo necesita). */
export type ProductoVenta = {
  id: number;
  nombre: string;
  unidadMedida: 'UND' | 'KG' | 'LB' | 'L';
  vendePorUnidad: boolean;
  precioUnidad: number | null;   // centavos
  nombreEmpaque: string;
  unidadesPorCaja: number | null;
  precioCaja: number | null;     // centavos
  stock: number;                 // milésimas
  imagenVersion: number | null;  // null si no tiene foto
  /** Si se buscó con el código de la caja, se agrega la caja directamente. */
  coincideCaja?: boolean;
  /** Medicamento que se vende solo con fórmula médica */
  requiereFormula: boolean;
  /** Vencimiento más próximo de lo que hay (AAAA-MM-DD), si tiene lotes */
  venceProximo: string | null;
  /** Hay un lote vencido entre lo que hay */
  loteVencido: boolean;
  /** Existe en el inventario pero no queda nada para vender */
  agotado: boolean;
};

export type LineaCarrito = {
  productoId: number;
  presentacion: 'UNIDAD' | 'CAJA';
  cantidad: number; // milésimas (1 unidad = 1000; 0,5 kg = 500)
  /** Precio que se cobra (centavos): el del producto o el que se escribió a mano al vender */
  precio: number;
};

export type MetodoPago = 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';

export type Comprobante = 'TIRILLA' | 'ELECTRONICA';

export type ResultadoVenta =
  | { ok: true; ventaId: number; total: number; vueltas: number }
  | { ok: false; error: string };
