package dev.fejda.nntienda.service;

public class StockInsuficienteException extends RuntimeException {
    public StockInsuficienteException(String producto) {
        super("Stock insuficiente de: " + producto);
    }
}
