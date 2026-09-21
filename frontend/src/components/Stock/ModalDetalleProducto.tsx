import type { Producto } from "../../types/producto";
import "./Estilos/modalDetalleProducto.css";
import engranaje from "../../assets/images/engranaje.svg";

interface ModalDetalleProductoProps {
  producto: Producto;
  desdeReposicion: boolean;
  onCerrar: () => void;
}

const ModalDetalleProducto = ({
  producto,
  desdeReposicion,
  onCerrar,
}: ModalDetalleProductoProps) => {
  const sinStock = producto.stockActual === 0;
  const unidadesFaltantes = Math.max(
    0,
    producto.stockMinimo - producto.stockActual
  );

  return (
    <div className="modal-detalle-overlay" onClick={onCerrar}>
      <div
        className="modal-detalle"
        onClick={(event) => event.stopPropagation()}
      >
        {/* ENCABEZADO */}
        <div className="modal-detalle-header">
          <div className="modal-detalle-titulo">
            <span className="modal-detalle-label">
              Detalle del producto
            </span>

            <div className="modal-detalle-nombre">
              <h2>{producto.nombre}</h2>

              <button
                type="button"
                className="modal-detalle-editar"
                onClick={() => {
                  // Más adelante abrimos el formulario de edición
                }}
                aria-label="Editar producto"
                title="Editar producto"
              >
                <img src={engranaje} alt="" />
              </button>
            </div>
          </div>

          <button
            type="button"
            className="modal-detalle-cerrar"
            onClick={onCerrar}
            aria-label="Cerrar"
          >
            ×
          </button>
        </div>

        {/* CONTENIDO */}
        <div className="modal-detalle-contenido">

          {/* ALERTA DE REPOSICIÓN */}
          {desdeReposicion && (
            <div
              className={`detalle-alerta-reposicion ${
                sinStock
                  ? "detalle-alerta-reposicion--danger"
                  : ""
              }`}
            >
              <div className="detalle-alerta-reposicion-icono">
                {sinStock ? "!" : "!"}
              </div>

              <div className="detalle-alerta-reposicion-contenido">
                <strong>
                  {sinStock
                    ? "Producto sin stock"
                    : "Producto necesita reposición"}
                </strong>

                <p>
                  {sinStock
                    ? `No hay unidades disponibles. Se necesitan al menos ${producto.stockMinimo} ${producto.unidadMedida.toLowerCase()} para alcanzar el stock mínimo.`
                    : `Hay ${producto.stockActual} ${producto.unidadMedida.toLowerCase()} disponibles y el mínimo es de ${producto.stockMinimo}. Faltan al menos ${unidadesFaltantes} ${producto.unidadMedida.toLowerCase()}.`}
                </p>
              </div>
            </div>
          )}

          {/* INFORMACIÓN GENERAL */}
          <section className="detalle-seccion">
            <h3>Información general</h3>

            <div className="detalle-grid">
              <div className="detalle-dato">
                <span>Código</span>
                <strong>{producto.codigo}</strong>
              </div>

              <div className="detalle-dato">
                <span>Marca</span>
                <strong>{producto.marca}</strong>
              </div>

              <div className="detalle-dato">
                <span>Rubro</span>
                <strong>{producto.rubro}</strong>
              </div>

              <div className="detalle-dato">
                <span>Unidad de medida</span>
                <strong>{producto.unidadMedida}</strong>
              </div>
            </div>

            {producto.descripcion && (
              <div className="detalle-dato detalle-dato--descripcion">
                <span>Descripción</span>
                <strong>{producto.descripcion}</strong>
              </div>
            )}
          </section>

          {/* STOCK */}
          <section className="detalle-seccion">
            <h3>Stock</h3>

            <div className="detalle-grid">
              <div className="detalle-dato">
                <span>Stock actual</span>
                <strong>{producto.stockActual}</strong>
              </div>

              <div className="detalle-dato">
                <span>Stock mínimo</span>
                <strong>{producto.stockMinimo}</strong>
              </div>

              <div className="detalle-dato">
                <span>Stock máximo</span>
                <strong>{producto.stockMaximo}</strong>
              </div>
            </div>
          </section>

          {/* INFORMACIÓN COMERCIAL */}
          <section className="detalle-seccion">
            <h3>Información comercial</h3>

            <div className="detalle-grid">
              <div className="detalle-dato">
                <span>Precio de venta</span>
                <strong>
                  ${producto.precioVenta.toLocaleString("es-AR")}
                </strong>
              </div>

              <div className="detalle-dato">
                <span>IVA</span>
                <strong>{producto.iva}%</strong>
              </div>
            </div>
          </section>

          {/* VENCIMIENTO */}
          <section className="detalle-seccion">
            <h3>Vencimiento</h3>

            <div className="detalle-dato">
              <span>Fecha de vencimiento</span>

              <strong>
                {producto.fechaVencimiento || "Sin vencimiento"}
              </strong>
            </div>
          </section>

          {/* PROVEEDORES */}
          <section className="detalle-seccion">
            <h3>Proveedores</h3>

            <div className="detalle-tags">
              {producto.proveedores?.length > 0 ? (
                producto.proveedores.map((proveedor) => (
                  <span key={proveedor}>{proveedor}</span>
                ))
              ) : (
                <span>Sin proveedores registrados</span>
              )}
            </div>
          </section>

          {/* ETIQUETAS */}
          <section className="detalle-seccion">
            <h3>Etiquetas</h3>

            <div className="detalle-tags">
              {producto.etiquetas?.length > 0 ? (
                producto.etiquetas.map((etiqueta) => (
                  <span key={etiqueta}>{etiqueta}</span>
                ))
              ) : (
                <span>Sin etiquetas</span>
              )}
            </div>
          </section>
        </div>

        {/* FOOTER */}
        <div className="modal-detalle-footer">
          <button
            type="button"
            className="modal-detalle-cerrar-button"
            onClick={onCerrar}
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};

export default ModalDetalleProducto;