package dev.fejda.nntienda.service;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.util.List;

/**
 * Lo único que envía el navegador: qué producto y cuántas unidades, y cuánto pagó el cliente.
 * Los PRECIOS nunca vienen del navegador: el servidor los lee de la base de datos.
 */
public record VentaRequest(
        @NotEmpty @Size(max = 100) List<@Valid Linea> lineas,
        @NotNull @DecimalMin("0.00") @Digits(integer = 12, fraction = 2) BigDecimal montoPagado) {

    public record Linea(
            @NotNull Long productoId,
            @Min(1) @Max(1000) int cantidad) {
    }
}
