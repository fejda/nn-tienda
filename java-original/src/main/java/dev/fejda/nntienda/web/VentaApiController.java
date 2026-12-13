package dev.fejda.nntienda.web;

import dev.fejda.nntienda.model.Venta;
import dev.fejda.nntienda.repository.ProductoRepository;
import dev.fejda.nntienda.service.VentaRequest;
import dev.fejda.nntienda.service.VentaService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.security.Principal;
import java.util.Map;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api")
public class VentaApiController {

    private static final Pattern CODIGO_VALIDO = Pattern.compile("^[A-Za-z0-9._\\-]{1,64}$");

    private final ProductoRepository productos;
    private final VentaService ventaService;

    public VentaApiController(ProductoRepository productos, VentaService ventaService) {
        this.productos = productos;
        this.ventaService = ventaService;
    }

    /** Busca un producto por su código de barras (para ver detalles o agregarlo a la venta). */
    @GetMapping("/productos/barras")
    public ResponseEntity<?> porCodigoDeBarras(@RequestParam("codigo") String codigo) {
        String c = codigo == null ? "" : codigo.trim();
        if (!CODIGO_VALIDO.matcher(c).matches()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Código de barras no válido"));
        }
        return productos.findByCodigoBarrasAndActivoTrue(c)
                .<ResponseEntity<?>>map(p -> ResponseEntity.ok(new ProductoDto(
                        p.getId(), p.getNombre(), p.getPrecioVenta(),
                        p.getCaracteristicas(), p.getParaQueSirve(),
                        p.getCantidadStock(), p.getImagenNombre())))
                .orElseGet(() -> ResponseEntity.status(404).body(Map.of("error", "Producto no encontrado")));
    }

    /** Registra la venta. Devuelve total y vueltas calculados por el SERVIDOR. */
    @PostMapping("/ventas")
    public ResponseEntity<VentaRespuesta> cobrar(@Valid @RequestBody VentaRequest req, Principal usuario) {
        Venta v = ventaService.registrar(req, usuario.getName());
        return ResponseEntity.ok(new VentaRespuesta(v.getId(), v.getTotal(), v.getMontoPagado(), v.getVueltas()));
    }

    /** Solo lo necesario: no se expone el costo ni datos internos. */
    public record ProductoDto(Long id, String nombre, BigDecimal precio,
                              String caracteristicas, String paraQueSirve,
                              int stock, String imagen) {}

    public record VentaRespuesta(Long ventaId, BigDecimal total, BigDecimal montoPagado, BigDecimal vueltas) {}
}
