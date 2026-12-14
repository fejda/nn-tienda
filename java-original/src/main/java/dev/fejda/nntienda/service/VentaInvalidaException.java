package dev.fejda.nntienda.service;

/** Error de negocio con un mensaje que SÍ es seguro mostrar al usuario. */
public class VentaInvalidaException extends RuntimeException {
    public VentaInvalidaException(String mensaje) {
        super(mensaje);
    }
}
