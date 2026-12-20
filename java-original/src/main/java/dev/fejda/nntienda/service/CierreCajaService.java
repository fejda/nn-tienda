package dev.fejda.nntienda.service;

import dev.fejda.nntienda.model.CierreCaja;
import dev.fejda.nntienda.model.Usuario;
import dev.fejda.nntienda.repository.CierreCajaRepository;
import dev.fejda.nntienda.repository.UsuarioRepository;
import dev.fejda.nntienda.repository.VentaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Service
public class CierreCajaService {

    private final VentaRepository ventas;
    private final CierreCajaRepository cierres;
    private final UsuarioRepository usuarios;

    public CierreCajaService(VentaRepository ventas, CierreCajaRepository cierres, UsuarioRepository usuarios) {
        this.ventas = ventas;
        this.cierres = cierres;
        this.usuarios = usuarios;
    }

    /** Arma el reporte de un día: cuántas ventas, qué se vendió, cuánto se ganó. */
    @Transactional(readOnly = true)
    public ReporteDia reporte(LocalDate fecha) {
        LocalDateTime ini = fecha.atStartOfDay();
        LocalDateTime fin = fecha.plusDays(1).atStartOfDay();

        // Ventas del día
        List<ReporteDia.FilaVenta> filasVenta = new ArrayList<>();
        BigDecimal totalVentas = BigDecimal.ZERO;
        for (VentaRepository.ResumenVenta v : ventas.ventasDelDia(ini, fin)) {
            filasVenta.add(new ReporteDia.FilaVenta(v.getId(), v.getFechaHora(), v.getTotal(),
                    v.getMontoPagado(), v.getVueltas(), v.getCajero()));
            totalVentas = totalVentas.add(v.getTotal());
        }

        // Productos vendidos
        List<ReporteDia.FilaProducto> filasProducto = new ArrayList<>();
        long unidades = 0;
        BigDecimal totalCosto = BigDecimal.ZERO;
        for (VentaRepository.ResumenProducto r : ventas.resumenPorProducto(ini, fin)) {
            long u = r.getUnidades().longValue();
            BigDecimal ingresos = r.getIngresos();
            BigDecimal costo = r.getCosto();
            filasProducto.add(new ReporteDia.FilaProducto(r.getProductoId(), r.getNombre(), u,
                    ingresos, costo, ingresos.subtract(costo)));
            unidades += u;
            totalCosto = totalCosto.add(costo);
        }

        int transacciones = filasVenta.size();
        BigDecimal ganancia = totalVentas.subtract(totalCosto);
        BigDecimal margen = totalVentas.signum() > 0
                ? ganancia.multiply(BigDecimal.valueOf(100)).divide(totalVentas, 1, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        BigDecimal ticket = transacciones > 0
                ? totalVentas.divide(BigDecimal.valueOf(transacciones), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        return new ReporteDia(fecha, transacciones, unidades, totalVentas, totalCosto, ganancia,
                margen, ticket, filasProducto, filasVenta);
    }

    /** Cierra la caja de un día y deja guardado el resumen. */
    @Transactional
    public CierreCaja cerrar(LocalDate fecha, BigDecimal efectivoContado, String observaciones, String username) {
        if (fecha.isAfter(LocalDate.now())) {
            throw new VentaInvalidaException("No puedes cerrar una fecha futura");
        }
        if (cierres.existsByFecha(fecha)) {
            throw new VentaInvalidaException("Ese día ya fue cerrado");
        }
        Usuario usuario = usuarios.findByUsername(username)
                .orElseThrow(() -> new VentaInvalidaException("Usuario no válido"));

        ReporteDia r = reporte(fecha);
        BigDecimal contado = efectivoContado.setScale(2, RoundingMode.HALF_UP);

        CierreCaja c = new CierreCaja();
        c.setFecha(fecha);
        c.setUsuario(usuario);
        c.setNumTransacciones(r.transacciones());
        c.setTotalVentas(r.totalVentas());
        c.setTotalCosto(r.totalCosto());
        c.setGanancia(r.ganancia());
        c.setEfectivoContado(contado);
        c.setDiferencia(contado.subtract(r.totalVentas()));      // contado - esperado
        c.setObservaciones(limpiar(observaciones));
        c = cierres.save(c);

        // Las ventas del día quedan asociadas a este cierre
        ventas.vincularACierre(c, fecha.atStartOfDay(), fecha.plusDays(1).atStartOfDay());
        return c;
    }

    @Transactional(readOnly = true)
    public Optional<CierreCaja> porId(Long id) {
        return cierres.buscarConUsuario(id);
    }

    @Transactional(readOnly = true)
    public Optional<CierreCaja> porFecha(LocalDate fecha) {
        return cierres.buscarPorFecha(fecha);
    }

    @Transactional(readOnly = true)
    public List<CierreCaja> historial() {
        return cierres.historial();
    }

    private String limpiar(String s) {
        if (s == null) return null;
        s = s.replaceAll("\\p{Cntrl}", " ").trim();
        if (s.isEmpty()) return null;
        return s.length() > 500 ? s.substring(0, 500) : s;
    }
}
