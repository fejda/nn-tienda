package dev.fejda.nntienda.security;

import dev.fejda.nntienda.repository.UsuarioRepository;
import org.springframework.context.event.EventListener;
import org.springframework.security.authentication.event.AuthenticationFailureBadCredentialsEvent;
import org.springframework.security.authentication.event.AuthenticationSuccessEvent;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Component
public class BloqueoLogin {

    private static final int MAX_INTENTOS = 5;
    private static final int MINUTOS_BLOQUEO = 15;

    private final UsuarioRepository usuarios;

    public BloqueoLogin(UsuarioRepository usuarios) {
        this.usuarios = usuarios;
    }

    @EventListener
    @Transactional
    public void alFallar(AuthenticationFailureBadCredentialsEvent evento) {
        String username = evento.getAuthentication().getName();
        usuarios.findByUsername(username).ifPresent(u -> {
            // Si el bloqueo anterior ya venció, se empieza a contar de nuevo
            if (u.getBloqueadoHasta() != null && !u.estaBloqueado()) {
                u.setIntentosFallidos(0);
                u.setBloqueadoHasta(null);
            }
            u.setIntentosFallidos(u.getIntentosFallidos() + 1);
            if (u.getIntentosFallidos() >= MAX_INTENTOS) {
                u.setBloqueadoHasta(LocalDateTime.now().plusMinutes(MINUTOS_BLOQUEO));
            }
        });
    }

    @EventListener
    @Transactional
    public void alEntrar(AuthenticationSuccessEvent evento) {
        String username = evento.getAuthentication().getName();
        usuarios.findByUsername(username).ifPresent(u -> {
            u.setIntentosFallidos(0);
            u.setBloqueadoHasta(null);
        });
    }
}
