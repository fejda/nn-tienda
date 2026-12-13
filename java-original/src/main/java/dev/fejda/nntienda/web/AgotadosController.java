package dev.fejda.nntienda.web;

import dev.fejda.nntienda.repository.ProductoRepository;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

/** Sección aparte: solo los productos agotados, con buscador. */
@Controller
public class AgotadosController {

    private final ProductoRepository productos;

    public AgotadosController(ProductoRepository productos) {
        this.productos = productos;
    }

    @GetMapping("/agotados")
    public String ver(@RequestParam(value = "q", defaultValue = "") String q, Model model) {
        String busqueda = Busqueda.limpiar(q);
        model.addAttribute("productos", productos.buscarAgotados(busqueda));
        model.addAttribute("totalAgotados", productos.countByActivoTrueAndCantidadStockLessThanEqual(0));
        model.addAttribute("q", busqueda);
        return "agotados";
    }
}
