/**
 * Administración (solo OWNER, la guardia llega en la etapa 2): estadísticas básicas del MVP.
 * Gráficos y comparaciones entre períodos son de Premium. La gestión de usuarios del MVP
 * (contraseñas del propietario y del empleado) se agrega con el módulo de acceso.
 */
import { formatearDinero } from '../../../shared/dinero';
import type { Producto } from '../../../shared/modelos';
import { listarProductos, resumenDelDia, type ResumenDelDia } from '../../api/fuentes';
import { useDatos } from '../../api/useDatos';
import alerta from '../../assets/iconos/adventencia.svg';
import ventasIcono from '../../assets/iconos/ingresos.svg';
import ingresosIcono from '../../assets/iconos/registrodia.svg';
import UltimasVentas from '../panel/UltimasVentas';
import { productosAReponer } from '../productos/estadoStock';
import AdminMetricCard from './AdminMetricCard';
import './PanelAdministracion.css';

export default function PaginaAdministracion() {
  const { datos: resumen } = useDatos<ResumenDelDia>(resumenDelDia, { totalVendidoCentavos: 0, cantidadVentas: 0 });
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
              <h2>Últimos registros de ventas</h2>
              <p>Actividad reciente registrada en el comercio</p>
            </div>
          </div>
          <UltimasVentas />
        </section>
      </div>
    </main>
  );
}
