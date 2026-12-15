/**
 * Administración (solo OWNER): estadísticas básicas del MVP. Gráficos y comparaciones
 * entre períodos son de Premium. Las contraseñas se gestionan en Ajustes.
 */
import { formatearDinero } from '../../../shared/dinero';
import type { Producto, ResumenDelDia } from '../../../shared/modelos';
import { listarProductos, resumenDelDia } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import alerta from '../../assets/iconos/adventencia.svg';
import ventasIcono from '../../assets/iconos/ingresos.svg';
import ingresosIcono from '../../assets/iconos/registrodia.svg';
import DevolucionesEmpleado from '../historial/DevolucionesEmpleado';
import HistorialVentas from '../historial/HistorialVentas';
import { productosAReponer } from '../productos/estadoStock';
import AdminMetricCard from './AdminMetricCard';
import './PanelAdministracion.css';

export default function PaginaAdministracion() {
  const { datos: resumen } = useDatos<ResumenDelDia>(resumenDelDia, {
    totalVendidoCentavos: 0,
    cantidadVentas: 0,
    porMetodo: { EFECTIVO: 0, TRANSFERENCIA: 0, TARJETA: 0 },
  });
  const { datos: productos } = useDatos<Producto[]>(listarProductos, []);
  const aReponer = productosAReponer(productos).length;

  return (
    <main className="panel-administracion">
      <div className="panel-administracion__container">
        <header className="panel-administracion__header">
          <div>
            <h1>Administración</h1>
            <p>Resumen general y gestión de tu negocio.</p>
          </div>
        </header>

        <section className="admin-summary">
          <div className="admin-summary__metrics">
            <AdminMetricCard
              titulo="Ingresos del día"
              valor={formatearDinero(resumen.totalVendidoCentavos)}
              detalle="Total vendido hoy"
              icono={ingresosIcono}
            />
            <AdminMetricCard
              titulo="Ventas realizadas"
              valor={String(resumen.cantidadVentas)}
              detalle="Ventas confirmadas hoy"
              icono={ventasIcono}
            />
            <AdminMetricCard
              titulo="Productos a reponer"
              valor={String(aReponer)}
              detalle="Sin stock o con stock bajo"
              icono={alerta}
            />
          </div>
        </section>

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
