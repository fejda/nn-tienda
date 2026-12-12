package dev.fejda.nntienda.service;

import dev.fejda.nntienda.model.DetalleVenta;
import dev.fejda.nntienda.model.Producto;
import dev.fejda.nntienda.model.Usuario;
import dev.fejda.nntienda.model.Venta;
import dev.fejda.nntienda.repository.CierreCajaRepository;
import dev.fejda.nntienda.repository.ProductoRepository;
import dev.fejda.nntienda.repository.UsuarioRepository;
import dev.fejda.nntienda.repository.VentaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.Map;
import java.util.TreeMap;

@Service
public class VentaService {

    private final ProductoRepository productos;
    private final VentaRepository ventas;
    private final UsuarioRepository usuarios;
    private final CierreCajaRepository cierres;

    public VentaService(ProductoRepository productos, VentaRepository ventas,
                        UsuarioRepository usuarios, CierreCajaRepository cierres) {
        this.productos = productos;
        this.ventas = ventas;
        this.usuarios = usuarios;
        this.cierres = cierres;
    }

    /**
     * Registra la venta COMPLETA o no registra nada:
     * si cualquier producto no tiene stock, se deshacen todos los descuentos (rollback).
     */
    @Transactional
    public Venta registrar(VentaRequest req, String username) {

        // Si la caja de hoy ya se cerró, no se aceptan más ventas (el reporte quedaría desactualizado)
        if (cierres.existsByFecha(LocalDate.now())) {
            throw new VentaInvalidaException("La caja de hoy ya fue cerrada. No se pueden registrar más ventas.");
        }

        Usuario usuario = usuarios.findByUsername(username)
                .orElseThrow(() -> new VentaInvalidaException("Usuario no válido"));

        // Une líneas repetidas y las ordena por id: evita bloqueos cruzados entre ventas simultáneas
        Map<Long, Integer> cantidades = new TreeMap<>();
        for (VentaRequest.Linea l : req.lineas()) {
            cantidades.merge(l.productoId(), l.cantidad(), Integer::sum);
        }

        Venta venta = new Venta();
        venta.setUsuario(usuario);
        BigDecimal total = BigDecimal.ZERO;

        for (Map.Entry<Long, Integer> e : cantidades.entrySet()) {
            int cantidad = e.getValue();
            if (cantidad > 1000) throw new VentaInvalidaException("Cantidad demasiado grande");

            Producto p = productos.findById(e.getKey())
                    .filter(Producto::isActivo)
                    .orElseThrow(() -> new VentaInvalidaException("Un producto ya no existe o fue desactivado"));

            // Descuento ATÓMICO: solo se aplica si hay stock suficiente
            if (productos.descontarStock(p.getId(), cantidad) == 0) {
                throw new StockInsuficienteException(p.getNombre());
            }

            BigDecimal subtotal = p.getPrecioVenta().multiply(BigDecimal.valueOf(cantidad));
            total = total.add(subtotal);

            DetalleVenta d = new DetalleVenta();
            d.setVenta(venta);
            d.setProducto(p);
            d.setCantidad(cantidad);
            d.setPrecioUnitario(p.getPrecioVenta());   // precio de ESTE momento (histórico)
            d.setCostoUnitario(p.getPrecioCosto());    // costo de ESTE momento (para la ganancia)
            d.setSubtotal(subtotal);
            venta.getDetalles().add(d);
        }

        total = total.setScale(2, RoundingMode.HALF_UP);
        BigDecimal pagado = req.montoPagado().setScale(2, RoundingMode.HALF_UP);

        if (pagado.compareTo(total) < 0) {
            throw new PagoInsuficienteException(total, pagado);
        }

        venta.setTotal(total);
        venta.setMontoPagado(pagado);
        venta.setVueltas(pagado.subtract(total));     // exacto: pagado - total
        return ventas.save(venta);
    }
}
