package dev.fejda.nntienda.repository;

import dev.fejda.nntienda.model.CierreCaja;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface CierreCajaRepository extends JpaRepository<CierreCaja, Long> {

    boolean existsByFecha(LocalDate fecha);

    // JOIN FETCH: trae también al usuario, para poder mostrar su nombre fuera de la transacción
    @Query("SELECT c FROM CierreCaja c JOIN FETCH c.usuario WHERE c.id = :id")
    Optional<CierreCaja> buscarConUsuario(@Param("id") Long id);

    @Query("SELECT c FROM CierreCaja c JOIN FETCH c.usuario WHERE c.fecha = :fecha")
    Optional<CierreCaja> buscarPorFecha(@Param("fecha") LocalDate fecha);

    @Query("SELECT c FROM CierreCaja c JOIN FETCH c.usuario ORDER BY c.fecha DESC")
    List<CierreCaja> historial();
}
