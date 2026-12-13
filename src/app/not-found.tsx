import Link from 'next/link';

export default function NoEncontrado() {
  return (
    <main className="pantalla-login">
      <div className="panel caja-login" style={{ textAlign: 'center' }}>
        <h1>No encontramos esa página</h1>
        <p><Link href="/">Volver al inicio</Link></p>
      </div>
    </main>
  );
}
