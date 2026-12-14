package dev.fejda.nntienda.web;

import dev.fejda.nntienda.model.Producto;
import dev.fejda.nntienda.repository.ProductoRepository;
import dev.fejda.nntienda.service.ImagenService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

import java.io.IOException;

@Controller
@RequestMapping("/productos")
public class ProductoController {

    private final ProductoRepository productos;
    private final ImagenService imagenes;

    public ProductoController(ProductoRepository productos, ImagenService imagenes) {
        this.productos = productos;
        this.imagenes = imagenes;
    }

    @GetMapping
    public String listar(@RequestParam(value = "q", defaultValue = "") String q, Model model) {
        String busqueda = Busqueda.limpiar(q);
        model.addAttribute("productos", productos.buscar(busqueda));
        model.addAttribute("q", busqueda);
        return "productos";
    }

    @GetMapping("/nuevo")
    public String nuevo(Model model) {
        model.addAttribute("form", new ProductoForm());
        model.addAttribute("titulo", "Nuevo producto");
        return "producto-form";
    }

    @GetMapping("/editar/{id}")
    public String editar(@PathVariable Long id, Model model) {
        Producto p = buscarActivo(id);

        ProductoForm f = new ProductoForm();
        f.setId(p.getId());
        f.setCodigoBarras(p.getCodigoBarras());
        f.setNombre(p.getNombre());
        f.setPrecioVenta(p.getPrecioVenta());
        f.setPrecioCosto(p.getPrecioCosto());
        f.setCaracteristicas(p.getCaracteristicas());
        f.setParaQueSirve(p.getParaQueSirve());
        f.setCantidadStock(p.getCantidadStock());
        f.setUmbralStockBajo(p.getUmbralStockBajo());

        model.addAttribute("form", f);
        model.addAttribute("titulo", "Editar producto");
        model.addAttribute("imagenActual", p.getImagenNombre());
        return "producto-form";
    }

    @PostMapping("/guardar")
    public String guardar(@Valid @ModelAttribute("form") ProductoForm form,
                          BindingResult errores,
                          @RequestParam(value = "imagen", required = false) MultipartFile imagen,
                          Model model,
                          RedirectAttributes redirect) {

        // 1. Código de barras único
        String codigo = form.getCodigoBarras();
        if (codigo != null && !codigo.isEmpty() && !errores.hasFieldErrors("codigoBarras")) {
            boolean repetido = (form.getId() == null)
                    ? productos.existsByCodigoBarras(codigo)
                    : productos.existsByCodigoBarrasAndIdNot(codigo, form.getId());
            if (repetido) {
                errores.rejectValue("codigoBarras", "duplicado", "Ya existe un producto con ese código de barras");
            }
        }
        if (errores.hasErrors()) return volverAlFormulario(form, model);

        // 2. Imagen (solo si se envió una)
        String nuevaImagen = null;
        if (imagen != null && !imagen.isEmpty()) {
            try {
                nuevaImagen = imagenes.guardarProducto(imagen);
            } catch (IllegalArgumentException e) {
                errores.reject("imagen", e.getMessage());
            } catch (IOException e) {
                errores.reject("imagen", "No se pudo guardar la imagen. Intenta de nuevo.");
            }
            if (errores.hasErrors()) return volverAlFormulario(form, model);
        }

        // 3. Guardar el producto
        Producto p = (form.getId() == null) ? new Producto() : buscarActivo(form.getId());
        String imagenAnterior = p.getImagenNombre();

        p.setCodigoBarras(codigo);
        p.setNombre(form.getNombre().trim());
        p.setPrecioVenta(form.getPrecioVenta());
        p.setPrecioCosto(form.getPrecioCosto());
        p.setCaracteristicas(form.getCaracteristicas());
        p.setParaQueSirve(form.getParaQueSirve());
        p.setCantidadStock(form.getCantidadStock());
        p.setUmbralStockBajo(form.getUmbralStockBajo());
        if (nuevaImagen != null) p.setImagenNombre(nuevaImagen);

        try {
            productos.save(p);
        } catch (RuntimeException e) {
            if (nuevaImagen != null) imagenes.eliminarProducto(nuevaImagen);   // no dejar archivos huérfanos
            throw e;
        }
        if (nuevaImagen != null && imagenAnterior != null) imagenes.eliminarProducto(imagenAnterior);

        redirect.addFlashAttribute("ok", "Producto guardado correctamente");
        return "redirect:/productos";
    }

    @PostMapping("/{id}/desactivar")
    public String desactivar(@PathVariable Long id, RedirectAttributes redirect) {
        Producto p = buscarActivo(id);
        p.setActivo(false);
        productos.save(p);
        redirect.addFlashAttribute("ok", "Producto desactivado");
        return "redirect:/productos";
    }

    // ---------- privados ----------

    private Producto buscarActivo(Long id) {
        return productos.findById(id)
                .filter(Producto::isActivo)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private String volverAlFormulario(ProductoForm form, Model model) {
        model.addAttribute("titulo", form.getId() == null ? "Nuevo producto" : "Editar producto");
        if (form.getId() != null) {
            productos.findById(form.getId())
                    .ifPresent(p -> model.addAttribute("imagenActual", p.getImagenNombre()));
        }
        return "producto-form";
    }
}
