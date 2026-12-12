package dev.fejda.nntienda.web;

import jakarta.validation.constraints.*;
import java.math.BigDecimal;

public class ProductoForm {

    private Long id;

    @NotBlank(message = "El código de barras es obligatorio")
    @Pattern(regexp = "^[A-Za-z0-9._\\-]{1,64}$",
             message = "Solo letras, números, punto, guion y guion bajo (máx. 64)")
    private String codigoBarras;

    @NotBlank(message = "El nombre es obligatorio")
    @Size(max = 150)
    private String nombre;

    @NotNull(message = "Indica el precio de venta")
    @DecimalMin(value = "0.00", message = "El precio no puede ser negativo")
    @Digits(integer = 10, fraction = 2)
    private BigDecimal precioVenta;

    @NotNull(message = "Indica el costo")
    @DecimalMin(value = "0.00", message = "El costo no puede ser negativo")
    @Digits(integer = 10, fraction = 2)
    private BigDecimal precioCosto = BigDecimal.ZERO;

    @Size(max = 2000)
    private String caracteristicas;

    @Size(max = 2000)
    private String paraQueSirve;

    @NotNull(message = "Indica la cantidad")
    @Min(value = 0, message = "La cantidad no puede ser negativa")
    private Integer cantidadStock = 0;

    @NotNull(message = "Indica el umbral de alarma")
    @Min(value = 0, message = "El umbral no puede ser negativo")
    private Integer umbralStockBajo = 5;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getCodigoBarras() { return codigoBarras; }
    /** Quita espacios al inicio y al final (algunos lectores agregan espacios). */
    public void setCodigoBarras(String codigoBarras) {
        this.codigoBarras = codigoBarras == null ? null : codigoBarras.trim();
    }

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
    public Integer getCantidadStock() { return cantidadStock; }
    public void setCantidadStock(Integer cantidadStock) { this.cantidadStock = cantidadStock; }
    public Integer getUmbralStockBajo() { return umbralStockBajo; }
    public void setUmbralStockBajo(Integer umbralStockBajo) { this.umbralStockBajo = umbralStockBajo; }
}
