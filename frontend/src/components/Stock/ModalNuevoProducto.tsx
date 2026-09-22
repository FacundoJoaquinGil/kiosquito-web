import { useState } from "react";
import "./Estilos/modalNuevoProducto.css";

interface ModalNuevoProductoProps {
  onCerrar: () => void;
}

const ModalNuevoProducto = ({
  onCerrar,
}: ModalNuevoProductoProps) => {
  const [unidad, setUnidad] = useState("Unidad");

  return (
    <div className="modal-overlay">

      <div className="modal-nuevo-producto">

        {/* HEADER */}

        <div className="modal-header">

          <div>
            <span>Inventario</span>

            <h2>Nuevo producto</h2>
          </div>

          <button
            type="button"
            className="modal-cerrar"
            onClick={onCerrar}
          >
            ×
          </button>

        </div>


        {/* FORMULARIO */}

        <form className="producto-form">

          <div className="form-grid">

            {/* NOMBRE */}

            <div className="form-group">
              <label>Nombre del producto</label>

              <input
                type="text"
                placeholder="Ingresá nombre del producto"
              />
            </div>


            {/* CÓDIGO */}

            <div className="form-group">
              <label>Código</label>

              <input
                type="text"
                placeholder="Ingresá código"
              />
            </div>


            {/* MARCA */}

            <div className="form-group">
              <label>Marca</label>

              <input
                type="text"
                placeholder="Ingresá marca"
              />
            </div>


            {/* RUBRO */}

            <div className="form-group">
              <label>Rubro</label>

              <input
                type="text"
                placeholder="Ingresá rubro"
              />
            </div>


            {/* DESCRIPCIÓN */}

            <div className="form-group form-group--full">
              <label>Descripción</label>

              <input
                type="text"
                placeholder="Ingresá descripción"
              />
            </div>


            {/* UNIDAD */}

            <div className="form-group">
              <label>Unidad de medida</label>

              <select
                value={unidad}
                onChange={(e) =>
                  setUnidad(e.target.value)
                }
              >
                <option>Unidad</option>
                <option>Kilogramo</option>
                <option>Gramo</option>
                <option>Litro</option>
                <option>Mililitro</option>
                <option>Pack</option>
                <option>Caja</option>
                <option>Docena</option>
              </select>
            </div>


            {/* STOCK ACTUAL */}

            <div className="form-group">
              <label>Stock actual</label>

              <input
                type="number"
                min="0"
                placeholder="Ingresá stock actual"
              />
            </div>


            {/* STOCK MÍNIMO */}

            <div className="form-group">
              <label>Stock mínimo</label>

              <input
                type="number"
                min="0"
                placeholder="Ingresá stock mínimo"
              />
            </div>


            {/* STOCK MÁXIMO */}

            <div className="form-group">
              <label>Stock máximo</label>

              <input
                type="number"
                min="0"
                placeholder="Ingresá stock máximo"
              />
            </div>


            {/* PRECIO COMPRA */}

            <div className="form-group">
              <label>Precio de compra</label>

              <input
                type="number"
                min="0"
                placeholder="Ingresá precio de compra"
              />
            </div>


            {/* PRECIO VENTA */}

            <div className="form-group">
              <label>Precio de venta</label>

              <input
                type="number"
                min="0"
                placeholder="Ingresá precio de venta"
              />
            </div>


            {/* IVA */}

            <div className="form-group">
              <label>IVA</label>

              <select defaultValue="">
                <option value="" disabled>
                  Ingresá IVA
                </option>

                <option value="0">0%</option>
                <option value="10.5">10,5%</option>
                <option value="21">21%</option>
                <option value="27">27%</option>
              </select>
            </div>


            {/* PROVEEDORES */}

            <div className="form-group form-group--full">
              <label>Proveedores</label>

              <input
                type="text"
                placeholder="Ingresá proveedores"
              />
            </div>


            {/* VENCIMIENTOS */}

            <div className="form-group form-group--full">
              <label>Vencimientos</label>

              <input
                type="date"
              />
            </div>


            {/* ETIQUETAS */}

            <div className="form-group form-group--full">
              <label>Etiquetas</label>

              <input
                type="text"
                placeholder="Ingresá etiquetas"
              />
            </div>

          </div>


          {/* FOOTER */}

          <div className="modal-footer">

            <button
              type="button"
              className="modal-btn modal-btn--cancelar"
              onClick={onCerrar}
            >
              Cancelar
            </button>

            <button
              type="submit"
              className="modal-btn modal-btn--guardar"
            >
              ✓
              Guardar producto
            </button>

          </div>

        </form>

      </div>

    </div>
  );
};

export default ModalNuevoProducto;