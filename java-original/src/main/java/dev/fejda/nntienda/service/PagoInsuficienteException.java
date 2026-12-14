package dev.fejda.nntienda.service;

import java.math.BigDecimal;

public class PagoInsuficienteException extends RuntimeException {
    public PagoInsuficienteException(BigDecimal total, BigDecimal pagado) {
        super("El pago (" + pagado.toPlainString() + ") no cubre el total (" + total.toPlainString() + ")");
    }
}
