package dev.fejda.nntienda.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "productos")
public class Producto {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Código de barras del producto (EAN-13, UPC, Code128, etc.). Único. */
    @NotBlank
    @Size(max = 64)
    @Column(name = "codigo_barras", nullable = false, unique = true, length = 64)
    private String codigoBarras;

    @NotBlank
    @Size(max = 150)
    @Column(nullable = false, length = 150)
    private String nombre;

    @NotNull
    @DecimalMin("0.00")
    @Column(name = "precio_venta", nullable = false, precision = 12, scale = 2)
    private BigDecimal precioVenta;

    @NotNull
    @DecimalMin("0.00")
    @Column(name = "precio_costo", nullable = false, precision = 12, scale = 2)
    private BigDecimal precioCosto = BigDecimal.ZERO;

    @JdbcTypeCode(SqlTypes.LONGVARCHAR)
    @Column(columnDefinition = "TEXT")
    private String caracteristicas;

    @JdbcTypeCode(SqlTypes.LONGVARCHAR)
    @Column(name = "para_que_sirve", columnDefinition = "TEXT")
    private String paraQueSirve;

    @Column(name = "imagen_nombre", length = 255)
    private String imagenNombre;

    @Min(0)
    @Column(name = "cantidad_stock", nullable = false)
    private int cantidadStock;

    @Min(0)
    @Column(name = "umbral_stock_bajo", nullable = false)
    private int umbralStockBajo = 5;

    @Column(nullable = false)
    private boolean activo = true;

    @Column(name = "creado_en", nullable = false, updatable = false)
    private LocalDateTime creadoEn;

    @Column(name = "actualizado_en", nullable = false)
    private LocalDateTime actualizadoEn;

    @PrePersist
    void antesDeGuardar() {
        creadoEn = LocalDateTime.now();
        actualizadoEn = creadoEn;
    }

    @PreUpdate
    void antesDeActualizar() {
        actualizadoEn = LocalDateTime.now();
    }

    /** Regla de la alarma: stock menor o igual al umbral. */
    @Transient
    public boolean isStockBajo() {
        return cantidadStock <= umbralStockBajo;
    }

    /** Agotado: no queda ninguna unidad. */
    @Transient
    public boolean isAgotado() {
        return cantidadStock <= 0;
    }

    public Long getId() { return id; }
    public String getCodigoBarras() { return codigoBarras; }
    public void setCodigoBarras(String codigoBarras) { this.codigoBarras = codigoBarras; }
    public String getNombre() { return nombre; }
    public void setNombre(String nombre) { this.nombre = nombre; }
    public BigDecimal getPrecioVenta() { return precioVenta; }
    public void setPrecioVenta(BigDecimal precioVenta) { this.precioVenta = precioVenta; }
    public BigDecimal getPrecioCosto() { return precioCosto; }
    public void setPrecioCosto(BigDecimal precioCosto) { this.precioCosto = precioCosto; }
    public String getCaracteristicas() { return caracteristicas; }
    public void setCaracteristicas(String caracteristicas) { this.caracteristicas = caracteristicas; }
    public String getParaQueSirve() { return paraQueSirve; }
    public void setParaQueSirve(String paraQueSirve) { this.paraQueSirve = paraQueSirve; }
    public String getImagenNombre() { return imagenNombre; }
    public void setImagenNombre(String imagenNombre) { this.imagenNombre = imagenNombre; }
    public int getCantidadStock() { return cantidadStock; }
    public void setCantidadStock(int cantidadStock) { this.cantidadStock = cantidadStock; }
    public int getUmbralStockBajo() { return umbralStockBajo; }
    public void setUmbralStockBajo(int umbralStockBajo) { this.umbralStockBajo = umbralStockBajo; }
    public boolean isActivo() { return activo; }
    public void setActivo(boolean activo) { this.activo = activo; }
    public LocalDateTime getCreadoEn() { return creadoEn; }
    public LocalDateTime getActualizadoEn() { return actualizadoEn; }
}
