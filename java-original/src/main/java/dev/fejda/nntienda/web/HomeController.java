package dev.fejda.nntienda.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class HomeController {

    @GetMapping("/")
    public String inicio() {
        return "redirect:/inventario";
    }

    @GetMapping("/login")
    public String login() {
        return "login";
    }
}
