import { Link } from 'react-router-dom';

import IconoBusqueda from '../../../ui/IconoBusqueda';
import { TODAS } from '../useVenta';
import '../estilos/ProductosVacios.css';

interface ProductosVaciosProps {
  catalogoVacio: boolean;
  busqueda: string;
  categoria: string;
  onLimpiar: () => void;
}

export default function ProductosVacios({ catalogoVacio, busqueda, categoria, onLimpiar }: ProductosVaciosProps) {
  const hayBusqueda = busqueda.trim().length > 0;
  const hayCategoria = categoria !== TODAS;

  let titulo = 'No se encontraron productos';
  let mensaje = 'Probá modificando los filtros de búsqueda.';
  if (catalogoVacio) {
    titulo = 'Todavía no hay productos cargados';
    mensaje = 'Cargá tus productos desde Stock para empezar a vender.';
  } else if (hayBusqueda) {
    titulo = 'No encontramos ese producto';
    mensaje = `No hay productos que coincidan con "${busqueda}".`;
  } else if (hayCategoria) {
    titulo = 'No hay productos en esta categoría';
    mensaje = 'Probá seleccionando otra categoría.';
  }

  return (
    <div className="productos-vacios">
      <IconoBusqueda size="normal" />

      <div className="productos-vacios-contenido">
        <h3>{titulo}</h3>
        <p>{mensaje}</p>
      </div>

      <div className="productos-vacios-acciones">
        {catalogoVacio ? (
          <Link to="/stock" className="productos-vacios-btn productos-vacios-btn-limpiar">
            Ir a Stock
          </Link>
        ) : (
          (hayBusqueda || hayCategoria) && (
            <button type="button" className="productos-vacios-btn productos-vacios-btn-limpiar" onClick={onLimpiar}>
              {hayBusqueda ? 'Limpiar búsqueda' : 'Ver todos los productos'}
            </button>
          )
        )}
      </div>
    </div>
  );
}
