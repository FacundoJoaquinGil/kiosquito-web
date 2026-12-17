/**
 * Administración (solo OWNER): estadísticas básicas del período, historial de ventas y
 * devoluciones del empleado. Gráficos y comparaciones entre períodos son de Premium.
 * Las contraseñas se gestionan en Ajustes.
 */
import type { Producto } from '../../../shared/modelos';
import { listarProductos } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import DevolucionesEmpleado from '../historial/DevolucionesEmpleado';
import HistorialVentas from '../historial/HistorialVentas';
import { productosAReponer } from '../productos/estadoStock';
import Estadisticas from './Estadisticas';
import './PanelAdministracion.css';

export default function PaginaAdministracion() {
  const { datos: productos } = useDatos<Producto[]>(listarProductos, []);
  const aReponer = productosAReponer(productos).length;

  return (
    <main className="panel-administracion pagina-completa">
      <div className="panel-administracion__container">
        <header className="panel-administracion__header">
          <div>
            <h1>Administración</h1>
            <p>Cómo le va a tu negocio. Elegí el período para ver ventas, medios de pago, caja y más vendidos.</p>
          </div>
        </header>

        <Estadisticas aReponer={aReponer} />

        <section className="admin-last-sales">
          <div className="admin-section-heading">
            <div>
              <h2>Historial de ventas</h2>
              <p>Todas las ventas, de la más nueva a la más vieja. Tocá una para ver el detalle.</p>
            </div>
          </div>
          <HistorialVentas />
        </section>

        <section className="admin-last-sales">
          <div className="admin-section-heading">
            <div>
              <h2>Devoluciones del empleado</h2>
              <p>Cancelaciones y devoluciones que hizo el empleado en su caja. Tocá una para ver la venta.</p>
            </div>
          </div>
          <DevolucionesEmpleado />
        </section>
      </div>
    </main>
  );
}
