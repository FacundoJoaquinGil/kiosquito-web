/**
 * Alta de producto con los campos del MVP.
 * Etapa 1: el formulario está migrado; guardar se conecta en la etapa 3
 * (validación en el servicio y movimiento de stock inicial).
 */
import { useTeclaEscape } from '../../../ui/useTeclaEscape';
import '../estilos/modalNuevoProducto.css';

interface ModalNuevoProductoProps {
  onCerrar: () => void;
}

export default function ModalNuevoProducto({ onCerrar }: ModalNuevoProductoProps) {
  useTeclaEscape(onCerrar);

  return (
    <div className="modal-overlay">
      <div className="modal-nuevo-producto" role="dialog" aria-modal="true" aria-labelledby="nuevo-producto-titulo">
        <div className="modal-header">
          <div>
            <span>Inventario</span>
            <h2 id="nuevo-producto-titulo">Nuevo producto</h2>
          </div>
          <button type="button" className="modal-cerrar" onClick={onCerrar} aria-label="Cerrar">
            ×
          </button>
        </div>

        <form className="producto-form" onSubmit={(evento) => evento.preventDefault()}>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="np-nombre">Nombre del producto</label>
              <input id="np-nombre" type="text" placeholder="Ej.: Alfajor de chocolate" autoFocus />
            </div>

            <div className="form-group">
              <label htmlFor="np-codigo">Código</label>
              <input id="np-codigo" type="text" placeholder="Código interno" />
            </div>

            <div className="form-group">
              <label htmlFor="np-categoria">Categoría</label>
              <input id="np-categoria" type="text" placeholder="Ej.: Golosinas" />
            </div>

            <div className="form-group">
              <label htmlFor="np-unidad">Se vende por</label>
              <select id="np-unidad" defaultValue="UNIDAD">
                <option value="UNIDAD">Unidad</option>
                <option value="KG">Kilo</option>
              </select>
            </div>

            <div className="form-group form-group--full">
              <label htmlFor="np-descripcion">Descripción (opcional)</label>
              <input id="np-descripcion" type="text" placeholder="Detalle opcional" />
            </div>

            <div className="form-group">
              <label htmlFor="np-precio">Precio de venta</label>
              <input id="np-precio" type="number" min="0" step="0.01" inputMode="decimal" placeholder="$ 0" />
            </div>

            <div className="form-group">
              <label htmlFor="np-stock">Stock inicial</label>
              <input id="np-stock" type="number" min="0" inputMode="decimal" placeholder="0" />
            </div>

            <div className="form-group">
              <label htmlFor="np-minimo">Stock mínimo (opcional)</label>
              <input id="np-minimo" type="number" min="0" inputMode="decimal" placeholder="Avisar cuando queden..." />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="modal-btn modal-btn--cancelar" onClick={onCerrar}>
              Cancelar
            </button>
            <button type="submit" className="modal-btn modal-btn--guardar" disabled title="Disponible cuando se conecte la carga de productos">
              ✓ Guardar producto
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
