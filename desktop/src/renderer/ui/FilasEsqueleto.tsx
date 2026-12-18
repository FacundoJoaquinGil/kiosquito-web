/**
 * Filas de esqueleto con la misma forma que una fila de lista (avatar, dos líneas, importe):
 * Registro y las listas de Inicio. En una <ul> van como <li>; si no, en un <div>.
 */
import { AvisoCargando, Bloque, anchoDe } from './Esqueleto';

interface FilasEsqueletoProps {
  filas: number;
  /** true cuando las filas van dentro de una <ul> que ya existe. */
  enLista?: boolean;
  /** Clase del contenedor cuando no van en lista. */
  clase?: string;
}

export default function FilasEsqueleto({ filas, enLista = false, clase = 'lista-movimientos' }: FilasEsqueletoProps) {
  const contenido = Array.from({ length: filas }, (_, indice) => {
    const fila = (
      <>
        <Bloque variante="avatar" />
        <span className="esqueleto-fila__texto">
          <Bloque ancho={anchoDe(indice)} />
          <Bloque ancho="35%" />
        </span>
        <Bloque ancho="72px" />
      </>
    );
    return enLista ? (
      <li key={indice} className="dashboard-list-item esqueleto-fila esqueleto-contenedor" aria-hidden="true">
        {fila}
      </li>
    ) : (
      <div key={indice} className="dashboard-list-item esqueleto-fila esqueleto-contenedor" aria-hidden="true">
        {fila}
      </div>
    );
  });

  if (enLista) return <>{contenido}</>;
  return (
    <div className={clase} aria-busy="true">
      <AvisoCargando />
      {contenido}
    </div>
  );
}
