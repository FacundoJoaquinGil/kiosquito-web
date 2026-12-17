/**
 * Registro del día: ventas y movimientos manuales de caja de hoy.
 * Etapa 4: ingresos y egresos de caja reales; las ventas se suman en la etapa 5.
 */
import Paginacion from '../../ui/Paginacion';
import BuscadorRegistro from './componentes/BuscadorRegistro';
import FiltrosRegistro from './componentes/FiltrosRegistro';
import ListaMovimientos from './componentes/ListaMovimientos';
import { useRegistro } from './useRegistro';
import './PanelRegistro.css';

export default function PaginaRegistro() {
  const registro = useRegistro();

  return (
    <div className="registro-container pagina-completa">
      <div className="registro-header">
        <h2>Registro del día</h2>
        <p>Revisá ventas, ingresos y movimientos de hoy.</p>
      </div>

      <div className="movimientos-section">
        <div className="movimientos-header">
          <div className="movimientos-title">
            <h3>Movimientos</h3>
            <p>Últimas ventas y movimientos registrados</p>
          </div>
          <BuscadorRegistro busqueda={registro.busqueda} onCambiar={registro.setBusqueda} />
        </div>

        <FiltrosRegistro filtroActivo={registro.filtro} onCambiar={registro.setFiltro} />

        <ListaMovimientos
          onCambio={registro.recargar}
          cargando={registro.cargando}
          sinMovimientos={registro.sinMovimientos}
          movimientos={registro.movimientos}
          busqueda={registro.busqueda}
          onLimpiarBusqueda={() => registro.setBusqueda('')}
        />

        <Paginacion paginaActual={registro.paginaActual} totalPaginas={registro.totalPaginas} onCambiarPagina={registro.setPagina} />
      </div>
    </div>
  );
}
