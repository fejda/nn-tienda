package dev.fejda.nntienda.repository;

import dev.fejda.nntienda.model.CierreCaja;
import dev.fejda.nntienda.model.Venta;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public interface VentaRepository extends JpaRepository<Venta, Long> {

    /** Una fila por producto vendido en el rango de fechas. */
    interface ResumenProducto {
        Long getProductoId();
        String getNombre();
        Number getUnidades();
        BigDecimal getIngresos();
        BigDecimal getCosto();
    }

    /** Una fila por venta. */
    interface ResumenVenta {
        Long getId();
        LocalDateTime getFechaHora();
        BigDecimal getTotal();
        BigDecimal getMontoPagado();
        BigDecimal getVueltas();
        String getCajero();
    }

    @Query("SELECT p.id AS productoId, p.nombre AS nombre, " +
           "SUM(d.cantidad) AS unidades, SUM(d.subtotal) AS ingresos, " +
           "SUM(d.cantidad * d.costoUnitario) AS costo " +
           "FROM DetalleVenta d JOIN d.venta v JOIN d.producto p " +
           "WHERE v.estado = dev.fejda.nntienda.model.EstadoVenta.COMPLETADA " +
           "AND v.fechaHora >= :ini AND v.fechaHora < :fin " +
           "GROUP BY p.id, p.nombre " +
           "ORDER BY SUM(d.cantidad) DESC, p.nombre ASC")
    List<ResumenProducto> resumenPorProducto(@Param("ini") LocalDateTime ini, @Param("fin") LocalDateTime fin);

    @Query("SELECT v.id AS id, v.fechaHora AS fechaHora, v.total AS total, " +
           "v.montoPagado AS montoPagado, v.vueltas AS vueltas, u.nombreCompleto AS cajero " +
           "FROM Venta v JOIN v.usuario u " +
           "WHERE v.estado = dev.fejda.nntienda.model.EstadoVenta.COMPLETADA " +
           "AND v.fechaHora >= :ini AND v.fechaHora < :fin " +
           "ORDER BY v.fechaHora ASC")
    List<ResumenVenta> ventasDelDia(@Param("ini") LocalDateTime ini, @Param("fin") LocalDateTime fin);

    /** Marca las ventas del día como pertenecientes a un cierre. */
    @Modifying
    @Query("UPDATE Venta v SET v.cierre = :cierre " +
           "WHERE v.fechaHora >= :ini AND v.fechaHora < :fin AND v.cierre IS NULL")
    int vincularACierre(@Param("cierre") CierreCaja cierre,
                        @Param("ini") LocalDateTime ini, @Param("fin") LocalDateTime fin);
}
