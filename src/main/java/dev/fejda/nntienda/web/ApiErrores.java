package dev.fejda.nntienda.web;

import dev.fejda.nntienda.service.PagoInsuficienteException;
import dev.fejda.nntienda.service.StockInsuficienteException;
import dev.fejda.nntienda.service.VentaInvalidaException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

/** Respuestas de error claras para la API de ventas, sin filtrar detalles internos. */
@RestControllerAdvice(assignableTypes = VentaApiController.class)
public class ApiErrores {

    private static final Logger log = LoggerFactory.getLogger(ApiErrores.class);

    @ExceptionHandler(StockInsuficienteException.class)
    ResponseEntity<Map<String, String>> stock(StockInsuficienteException e) {
        return ResponseEntity.status(409).body(Map.of("error", e.getMessage()));
    }

    @ExceptionHandler(PagoInsuficienteException.class)
    ResponseEntity<Map<String, String>> pago(PagoInsuficienteException e) {
        return ResponseEntity.badRequest().body(Map.of("error", "El pago no cubre el total de la venta"));
    }

    @ExceptionHandler(VentaInvalidaException.class)
    ResponseEntity<Map<String, String>> negocio(VentaInvalidaException e) {
        return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
    }

    @ExceptionHandler({MethodArgumentNotValidException.class, HttpMessageNotReadableException.class})
    ResponseEntity<Map<String, String>> datosInvalidos(Exception e) {
        return ResponseEntity.badRequest().body(Map.of("error", "Datos de la venta no válidos"));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Map<String, String>> general(Exception e) {
        log.error("Error inesperado en la API de ventas", e);   // el detalle queda SOLO en el log
        return ResponseEntity.status(500).body(Map.of("error", "Ocurrió un error. Intenta de nuevo."));
    }
}
