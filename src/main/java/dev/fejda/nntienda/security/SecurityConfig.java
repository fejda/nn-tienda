package dev.fejda.nntienda.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain filtros(HttpSecurity http) throws Exception {
        http
            .authorizeHttpRequests(a -> a
                // Públicas: estilos, scripts, imágenes de la interfaz y la página de login
                .requestMatchers("/css/**", "/js/**", "/img/**", "/logo.svg", "/login", "/error").permitAll()
                // Solo administrador
                .requestMatchers("/cierre/**", "/usuarios/**",
                                 "/productos/nuevo", "/productos/editar/**",
                                 "/productos/guardar", "/productos/*/desactivar").hasRole("ADMIN")
                // Todo lo demás exige haber iniciado sesión (incluye /venta y /api/**)
                .anyRequest().authenticated())
            .formLogin(f -> f
                .loginPage("/login")
                .defaultSuccessUrl("/inventario", true)
                .failureUrl("/login?error"))
            .logout(l -> l
                .logoutUrl("/logout")
                .logoutSuccessUrl("/login?salio")
                .invalidateHttpSession(true)
                .deleteCookies("JSESSIONID"))
            .sessionManagement(s -> s.sessionFixation(sf -> sf.migrateSession()))
            .headers(h -> h
                .contentTypeOptions(Customizer.withDefaults())
                .frameOptions(fr -> fr.deny())
                .contentSecurityPolicy(csp -> csp.policyDirectives(
                    "default-src 'self'; img-src 'self' data: blob:; " +
                    "script-src 'self' 'unsafe-inline'; " +
                    "style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")));
        // CSRF queda activo por defecto. No lo desactives.
        return http.build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }
}
