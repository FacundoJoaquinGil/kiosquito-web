import IconoBusqueda from "../IconoBusqueda/IconoBusqueda";
import "./estilos/ProductosVacios.css";

interface ProductosVaciosProps {
  busqueda: string;
  categoria: string;
  onLimpiar: () => void;
}

const ProductosVacios = ({
  busqueda,
  categoria,
  onLimpiar,
}: ProductosVaciosProps) => {

  const hayBusqueda = busqueda.trim().length > 0;
  const hayCategoria = categoria !== "Todos";

  let titulo = "No se encontraron productos";
  let mensaje = "Probá modificando los filtros de búsqueda.";

  if (hayBusqueda) {
    titulo = "No encontramos ese producto";
    mensaje = `No hay productos que coincidan con "${busqueda}".`;
  } else if (hayCategoria) {
    titulo = "No hay productos en esta categoría";
    mensaje = "Probá seleccionando otra categoría.";
  }

  return (
    <div className="productos-vacios">

      <IconoBusqueda  size="normal" />

      <div className="productos-vacios-contenido">

        <h3>{titulo}</h3>

        <p>{mensaje}</p>

      </div>

      <div className="productos-vacios-acciones">

        {(hayBusqueda || hayCategoria) && (
          <button
            type="button"
            className="productos-vacios-btn productos-vacios-btn-limpiar"
            onClick={onLimpiar}
          >
            {hayBusqueda
              ? "Limpiar búsqueda"
              : "Ver todos los productos"}
          </button>
        )}
      </div>

    </div>
  );
};

export default ProductosVacios;