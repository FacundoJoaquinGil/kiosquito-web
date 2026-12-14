import type { ReactNode } from 'react';

export default function Seccion({ titulo, detalle, children }: { titulo: string; detalle: string; children: ReactNode }) {
  return (
    <section className="configuracion__seccion" aria-label={titulo}>
      <header className="configuracion__seccion-encabezado">
        <h2>{titulo}</h2>
        <p>{detalle}</p>
      </header>
      {children}
    </section>
  );
}
