/**
 * Estadísticas básicas del MVP (propietario): cifras y tablas del período elegido.
 * Todas salen del proceso principal (reportes:periodo); los gráficos son de Premium.
 */
import { useEffect, useState } from 'react';

import { formatearCantidad, formatearDinero } from '../../../shared/dinero';
import { METODOS_PAGO, NOMBRE_METODO_PAGO, type EstadisticasPeriodo } from '../../../shared/modelos';
import { llamar, mensajeDeError } from '../../api/llamar';
import alerta from '../../assets/iconos/adventencia.svg';
import ventasIcono from '../../assets/iconos/ingresos.svg';
import ingresosIcono from '../../assets/iconos/registrodia.svg';
import carrito from '../../assets/iconos/carrito.svg';
import { Aviso } from '../../ui/Formulario';
import AdminMetricCard from './AdminMetricCard';
import { PERIODOS, diaCorto, rangoDePeriodo, type Periodo } from './periodos';
import './estadisticas.css';

function signo(centavos: number): string {
  return centavos < 0 ? `− ${formatearDinero(-centavos)}` : formatearDinero(centavos);
}

export default function Estadisticas({ aReponer }: { aReponer: number }) {
  const [periodo, setPeriodo] = useState<Periodo>('Hoy');
  const [datos, setDatos] = useState<EstadisticasPeriodo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    llamar(window.kiosquito.reportes.periodo(rangoDePeriodo(periodo))).then(
      (resultado) => {
        if (!vigente) return;
        setDatos(resultado);
        setError(null);
      },
      (problema: unknown) => {
        if (vigente) setError(mensajeDeError(problema));
      },
    );
    return () => {
      vigente = false;
    };
  }, [periodo]);

  const deUnDia = datos !== null && datos.desde === datos.hasta;

  return (
    <section className="estadisticas" aria-label="Estadísticas">
      <div className="estadisticas__periodos" role="radiogroup" aria-label="Período">
        {PERIODOS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={periodo === p}
            className={`stock-filtro${periodo === p ? ' stock-filtro--activo' : ''}`}
            onClick={() => setPeriodo(p)}
          >
            {p}
          </button>
        ))}
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}

      {datos && (
        <>
          <div className="admin-summary__metrics estadisticas__tarjetas">
            <AdminMetricCard
              titulo="Vendido"
              valor={signo(datos.netoCentavos)}
              detalle={
                datos.devueltoCentavos > 0
                  ? `${formatearDinero(datos.brutoCentavos)} menos ${formatearDinero(datos.devueltoCentavos)} devuelto`
                  : 'Neto de devoluciones'
              }
              icono={ingresosIcono}
            />
            <AdminMetricCard
              titulo="Ventas"
              valor={String(datos.cantidadVentas)}
              detalle={datos.cantidadCanceladas > 0 ? `y ${datos.cantidadCanceladas} canceladas` : 'Sin cancelaciones'}
              icono={ventasIcono}
            />
            <AdminMetricCard
              titulo="Ticket promedio"
              valor={formatearDinero(Math.max(datos.ticketPromedioCentavos, 0))}
              detalle="Vendido ÷ ventas"
              icono={carrito}
            />
            <AdminMetricCard titulo="Productos a reponer" valor={String(aReponer)} detalle="Hoy, sin stock o con stock bajo" icono={alerta} />
          </div>

          <div className="estadisticas__grilla">
            <article className="estadisticas__bloque">
              <h3>Por medio de pago</h3>
              <table className="estadisticas__tabla">
                <thead>
                  <tr>
                    <th>Medio</th>
                    <th>Vendido</th>
                    <th>Devuelto</th>
                    <th>Neto</th>
                  </tr>
                </thead>
                <tbody>
                  {METODOS_PAGO.map((m) => (
                    <tr key={m}>
                      <td>{NOMBRE_METODO_PAGO[m]}</td>
                      <td>{formatearDinero(datos.porMetodo[m].brutoCentavos)}</td>
                      <td>{datos.porMetodo[m].devueltoCentavos > 0 ? `− ${formatearDinero(datos.porMetodo[m].devueltoCentavos)}` : '—'}</td>
                      <td>
                        <strong>{signo(datos.porMetodo[m].netoCentavos)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </article>

            <article className="estadisticas__bloque">
              <h3>Caja</h3>
              <dl className="estadisticas__lista">
                <div>
                  <dt>Cierres</dt>
                  <dd>{datos.caja.cierres}</dd>
                </div>
                <div>
                  <dt>Faltantes</dt>
                  <dd className={datos.caja.faltantesCentavos > 0 ? 'estadisticas__falta' : undefined}>
                    {datos.caja.faltantesCentavos > 0 ? `− ${formatearDinero(datos.caja.faltantesCentavos)}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt>Sobrantes</dt>
                  <dd>{datos.caja.sobrantesCentavos > 0 ? formatearDinero(datos.caja.sobrantesCentavos) : '—'}</dd>
                </div>
                <div>
                  <dt>Devuelto por el empleado</dt>
                  <dd className={datos.devolucionesEmpleadoCentavos > 0 ? 'estadisticas__atencion' : undefined}>
                    {datos.devolucionesEmpleadoCentavos > 0 ? formatearDinero(datos.devolucionesEmpleadoCentavos) : '—'}
                  </dd>
                </div>
              </dl>
            </article>
          </div>

          <div className="estadisticas__grilla">
            <article className="estadisticas__bloque">
              <h3>Más vendidos</h3>
              {datos.masVendidos.length === 0 ? (
                <p className="estadisticas__vacio">Sin ventas en el período.</p>
              ) : (
                <table className="estadisticas__tabla">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th>Cantidad</th>
                      <th>Importe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {datos.masVendidos.map((p, indice) => (
                      <tr key={p.productoId}>
                        <td>
                          <span className="estadisticas__puesto">{indice + 1}</span>
                          {p.nombre}
                        </td>
                        <td>{formatearCantidad(p.cantidadMilesimas, p.unidad)}</td>
                        <td>{formatearDinero(p.importeCentavos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </article>

            {!deUnDia && (
              <article className="estadisticas__bloque">
                <h3>Por día</h3>
                <table className="estadisticas__tabla">
                  <thead>
                    <tr>
                      <th>Día</th>
                      <th>Ventas</th>
                      <th>Vendido</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...datos.porDia].reverse().map((d) => (
                      <tr key={d.fecha}>
                        <td>{diaCorto(d.fecha)}</td>
                        <td>{d.cantidadVentas}</td>
                        <td>{d.netoCentavos === 0 && d.cantidadVentas === 0 ? '—' : signo(d.netoCentavos)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </article>
            )}
          </div>
        </>
      )}
    </section>
  );
}
