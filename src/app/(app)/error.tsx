'use client';

/** Si algo falla (por ejemplo, se cae la conexión a la base de datos), se muestra esto en vez de una pantalla en blanco. */
export default function ErrorApp({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="panel" style={{ textAlign: 'center' }}>
      <h1>Algo salió mal</h1>
      <p className="suave">Revisa tu conexión a internet e inténtalo de nuevo.</p>
      <button type="button" onClick={reset}>Reintentar</button>
    </div>
  );
}
