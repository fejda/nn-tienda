package dev.fejda.nntienda.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/** Resumen de un día de ventas: lo que se mostrará en el cierre de caja. */
public record ReporteDia(
        LocalDate fecha,
        int transacciones,
        long unidades,
        BigDecimal totalVentas,
        BigDecimal totalCosto,
        BigDecimal ganancia,
        BigDecimal margenPorcentaje,
        BigDecimal ticketPromedio,
        List<FilaProducto> productos,
        List<FilaVenta> ventas) {

    public record FilaProducto(Long productoId, String nombre, long unidades,
                               BigDecimal ingresos, BigDecimal costo, BigDecimal ganancia) {}

    public record FilaVenta(Long id, LocalDateTime fechaHora, BigDecimal total,
                            BigDecimal montoPagado, BigDecimal vueltas, String cajero) {}
}
