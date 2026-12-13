package dev.fejda.nntienda.security;

import dev.fejda.nntienda.model.Usuario;
import dev.fejda.nntienda.repository.UsuarioRepository;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class UsuarioDetailsService implements UserDetailsService {

    private final UsuarioRepository usuarios;

    public UsuarioDetailsService(UsuarioRepository usuarios) {
        this.usuarios = usuarios;
    }

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        Usuario u = usuarios.findByUsername(username)
                .orElseThrow(() -> new UsernameNotFoundException("No existe"));

        return User.withUsername(u.getUsername())
                .password(u.getPasswordHash())      // hash BCrypt guardado en la BD
                .roles(u.getRol().name())           // ADMIN o CAJERO
                .disabled(!u.isActivo())            // usuario desactivado no entra
                .accountLocked(u.estaBloqueado())   // bloqueado por intentos fallidos
                .build();
    }
}
