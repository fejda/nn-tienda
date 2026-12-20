package dev.fejda.nntienda.web;

import dev.fejda.nntienda.repository.ProductoRepository;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;

@Controller
@RequestMapping("/inventario")
public class InventarioController {

    private final ProductoRepository productos;

    public InventarioController(ProductoRepository productos) {
        this.productos = productos;
    }

    @GetMapping
    public String ver(@RequestParam(value = "q", defaultValue = "") String q, Model model) {
        String busqueda = Busqueda.limpiar(q);
        model.addAttribute("productos", productos.buscar(busqueda));
        model.addAttribute("bajos", productos.findStockBajo().size());
        model.addAttribute("agotados", productos.countByActivoTrueAndCantidadStockLessThanEqual(0));
        model.addAttribute("q", busqueda);
        return "inventario";
    }
}
