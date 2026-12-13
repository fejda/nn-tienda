package dev.fejda.nntienda.web;

import jakarta.validation.constraints.*;
import org.springframework.format.annotation.DateTimeFormat;

import java.math.BigDecimal;
import java.time.LocalDate;

public class CierreForm {

    @NotNull(message = "Falta la fecha del cierre")
    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
    private LocalDate fecha;

    @NotNull(message = "Indica el efectivo que contaste en caja")
    @DecimalMin(value = "0.00", message = "El efectivo no puede ser negativo")
    @Digits(integer = 12, fraction = 2, message = "Número no válido")
    private BigDecimal efectivoContado;

    @Size(max = 500, message = "Máximo 500 caracteres")
    private String observaciones;

    public CierreForm() {}

    public CierreForm(LocalDate fecha) {
        this.fecha = fecha;
    }

    public LocalDate getFecha() { return fecha; }
    public void setFecha(LocalDate fecha) { this.fecha = fecha; }
    public BigDecimal getEfectivoContado() { return efectivoContado; }
    public void setEfectivoContado(BigDecimal efectivoContado) { this.efectivoContado = efectivoContado; }
    public String getObservaciones() { return observaciones; }
    public void setObservaciones(String observaciones) { this.observaciones = observaciones; }
}
