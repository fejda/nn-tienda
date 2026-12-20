/**
 * Lo que se saca de una factura de compra, venga de donde venga (foto, PDF, Excel, XML).
 * Este archivo lo usan el navegador y el servidor.
 */

export type FilaFactura = {
  descripcion: string;
  codigo: string | null;          // código de barras o referencia del proveedor
  cantidad: number;               // como viene en la factura (puede ser cajas o unidades)
  costoUnitario: number | null;   // pesos (con decimales), lo que costó cada cantidad
  total: number | null;           // pesos de la línea
  lote: string | null;
  vencimiento: string | null;     // AAAA-MM-DD
};

export type EncabezadoFactura = {
  proveedor: string | null;
  nit: string | null;
  numero: string | null;
  fecha: string | null;           // AAAA-MM-DD
  total: number | null;           // pesos
};

export type FacturaLeida = EncabezadoFactura & {
  filas: FilaFactura[];
  avisos: string[];
};

export type OrigenFactura = 'FOTO' | 'PDF' | 'EXCEL' | 'XML' | 'MANUAL';
