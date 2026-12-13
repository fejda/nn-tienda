import 'server-only';
import { consulta, unaFila } from './db';
import { aCentavos } from './numeros';

export type Cierre = {
  id: number; fecha: string; cajero: string; transacciones: number; totalVentas: number; totalCosto: number;
  ganancia: number; efectivoEsperado: number; efectivoContado: number; diferencia: number;
  observaciones: string | null; cerradoEn: Date;
};

type Fila = {
  id: number; fecha: string; cajero: string; num_transacciones: number; total_ventas: string; total_costo: string;
  ganancia: string; efectivo_esperado: string; efectivo_contado: string; diferencia: string;
  observaciones: string | null; cerrado_en: Date;
};

const SELECT = `SELECT c.*, u.nombre_completo AS cajero FROM cierres_caja c JOIN usuarios u ON u.id = c.usuario_id`;

const aCierre = (f: Fila): Cierre => ({
  id: f.id, fecha: f.fecha, cajero: f.cajero, transacciones: f.num_transacciones,
  totalVentas: aCentavos(f.total_ventas), totalCosto: aCentavos(f.total_costo), ganancia: aCentavos(f.ganancia),
  efectivoEsperado: aCentavos(f.efectivo_esperado), efectivoContado: aCentavos(f.efectivo_contado),
  diferencia: aCentavos(f.diferencia), observaciones: f.observaciones, cerradoEn: f.cerrado_en,
});

export async function cierreDe(fecha: string): Promise<Cierre | null> {
  const f = await unaFila<Fila>(`${SELECT} WHERE c.fecha = $1`, [fecha]);
  return f ? aCierre(f) : null;
}

export async function ultimosCierres(limite = 30): Promise<Cierre[]> {
  return (await consulta<Fila>(`${SELECT} ORDER BY c.fecha DESC LIMIT $1`, [limite])).map(aCierre);
}
