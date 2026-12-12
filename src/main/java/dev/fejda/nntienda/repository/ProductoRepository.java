package dev.fejda.nntienda.repository;

import dev.fejda.nntienda.model.Producto;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ProductoRepository extends JpaRepository<Producto, Long> {

    Optional<Producto> findByCodigoBarrasAndActivoTrue(String codigoBarras);

    List<Producto> findByActivoTrueOrderByNombreAsc();

    boolean existsByCodigoBarras(String codigoBarras);

    boolean existsByCodigoBarrasAndIdNot(String codigoBarras, Long id);

    long countByActivoTrueAndCantidadStockLessThanEqual(int cantidad);

    @Query("SELECT p FROM Producto p WHERE p.activo = true AND p.cantidadStock <= p.umbralStockBajo")
    List<Producto> findStockBajo();

    /** Buscador: por nombre o por código de barras. Con q vacío devuelve todos los productos activos. */
    @Query("SELECT p FROM Producto p WHERE p.activo = true AND (" +
           ":q = '' OR LOWER(p.nombre) LIKE LOWER(CONCAT('%', :q, '%')) " +
           "OR p.codigoBarras LIKE CONCAT('%', :q, '%')) " +
           "ORDER BY p.nombre ASC")
    List<Producto> buscar(@Param("q") String q);

    /** Solo los agotados (sin unidades), con buscador opcional. */
    @Query("SELECT p FROM Producto p WHERE p.activo = true AND p.cantidadStock <= 0 AND (" +
           ":q = '' OR LOWER(p.nombre) LIKE LOWER(CONCAT('%', :q, '%')) " +
           "OR p.codigoBarras LIKE CONCAT('%', :q, '%')) " +
           "ORDER BY p.nombre ASC")
    List<Producto> buscarAgotados(@Param("q") String q);

    /** Descuento atómico: solo se aplica si hay stock suficiente. Devuelve 0 si no alcanzó. */
    @Modifying
    @Query("UPDATE Producto p SET p.cantidadStock = p.cantidadStock - :cant " +
           "WHERE p.id = :id AND p.cantidadStock >= :cant")
    int descontarStock(@Param("id") Long id, @Param("cant") int cant);
}
