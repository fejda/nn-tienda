package dev.fejda.nntienda.web;

import dev.fejda.nntienda.model.CierreCaja;
import dev.fejda.nntienda.service.CierreCajaService;
import dev.fejda.nntienda.service.VentaInvalidaException;
import jakarta.validation.Valid;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.support.RedirectAttributes;

import java.security.Principal;
import java.time.LocalDate;
import java.util.Optional;

/** Cierre de caja: solo el administrador (ver SecurityConfig: /cierre/**). */
@Controller
@RequestMapping("/cierre")
public class CierreController {

    private final CierreCajaService servicio;

    public CierreController(CierreCajaService servicio) {
        this.servicio = servicio;
    }

    /** Reporte del día (por defecto hoy) con el formulario para cerrar la caja. */
    @GetMapping
    public String ver(@RequestParam(value = "fecha", required = false)
                      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate fecha,
                      Model model) {

        LocalDate hoy = LocalDate.now();
        LocalDate dia = (fecha == null || fecha.isAfter(hoy)) ? hoy : fecha;

        Optional<CierreCaja> yaCerrado = servicio.porFecha(dia);
        if (yaCerrado.isPresent()) {
            return "redirect:/cierre/" + yaCerrado.get().getId();
        }
        prepararVista(dia, model);
        model.addAttribute("form", new CierreForm(dia));
        model.addAttribute("cierre", null);
        return "cierre";
    }

    /** Reporte de un día que ya fue cerrado. */
    @GetMapping("/{id:\\d+}")
    public String detalle(@PathVariable Long id, Model model) {
        CierreCaja c = servicio.porId(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        prepararVista(c.getFecha(), model);
        model.addAttribute("cierre", c);
        return "cierre";
    }

    @GetMapping("/historial")
    public String historial(Model model) {
        model.addAttribute("cierres", servicio.historial());
        return "cierre-historial";
    }

    @PostMapping("/cerrar")
    public String cerrar(@Valid @ModelAttribute("form") CierreForm form,
                         BindingResult errores,
                         Principal principal,
                         Model model,
                         RedirectAttributes redirect) {

        LocalDate hoy = LocalDate.now();
        if (form.getFecha() != null && form.getFecha().isAfter(hoy)) {
            errores.rejectValue("fecha", "futura", "No puedes cerrar una fecha futura");
        }

        if (!errores.hasErrors()) {
            try {
                CierreCaja c = servicio.cerrar(form.getFecha(), form.getEfectivoContado(),
                        form.getObservaciones(), principal.getName());
                redirect.addFlashAttribute("ok", "Caja cerrada correctamente");
                return "redirect:/cierre/" + c.getId();
            } catch (VentaInvalidaException e) {
                errores.reject("cierre", e.getMessage());
            } catch (DataIntegrityViolationException e) {
                errores.reject("cierre", "Ese día ya fue cerrado");
            }
        }

        prepararVista(form.getFecha() == null ? hoy : form.getFecha(), model);
        model.addAttribute("cierre", null);
        return "cierre";
    }

    private void prepararVista(LocalDate dia, Model model) {
        model.addAttribute("fecha", dia);
        model.addAttribute("reporte", servicio.reporte(dia));
    }
}
