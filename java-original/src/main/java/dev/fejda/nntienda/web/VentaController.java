package dev.fejda.nntienda.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** Pantalla de venta (escáner de código de barras + carrito + cobro). */
@Controller
public class VentaController {

    @GetMapping("/venta")
    public String pantallaVenta() {
        return "venta";
    }
}
