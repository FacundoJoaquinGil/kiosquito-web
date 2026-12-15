/** Números de una sesión de caja: abierta (en vivo) o cerrada (congelados). */
import { formatearDinero } from '../../../../shared/dinero';
import type { SesionCaja } from '../../../../shared/modelos';
import { fechaHoraCorta } from '../../../ui/texto';

export function textoDiferencia(centavos: number): string {
  if (centavos === 0) return 'Coincide';
  return centavos > 0 ? `Sobran ${formatearDinero(centavos)}` : `Faltan ${formatearDinero(-centavos)}`;
}

const rol = (r: 'OWNER' | 'EMPLOYEE' | null) => (r === 'OWNER' ? 'Propietario' : 'Empleado');

export default function ResumenSesion({ sesion }: { sesion: SesionCaja }) {
  const { totales } = sesion;
  const cerrada = sesion.estado === 'CERRADA';
  return (
    <div className="caja-resumen">
      <p className="caja-resumen__fechas">
        Abierta el {fechaHoraCorta(sesion.abiertaEn)} por {rol(sesion.abiertaPor)}
        {cerrada && sesion.cerradaEn && ` · cerrada el ${fechaHoraCorta(sesion.cerradaEn)} por ${rol(sesion.cerradaPor)}`}
      </p>
      <dl className="caja-resumen__lista">
        <div>
          <dt>Efectivo al abrir</dt>
          <dd>{formatearDinero(sesion.montoInicialCentavos)}</dd>
        </div>
        <div>
          <dt>Ventas en efectivo</dt>
          <dd>+ {formatearDinero(totales.ventasEfectivoCentavos)}</dd>
        </div>
        <div>
          <dt>Ingresos</dt>
          <dd>+ {formatearDinero(totales.ingresosCentavos)}</dd>
        </div>
        <div>
          <dt>Egresos</dt>
          <dd>− {formatearDinero(totales.egresosCentavos)}</dd>
        </div>
        {totales.devolucionesCentavos > 0 && (
          <div>
            <dt>Devoluciones en efectivo</dt>
            <dd>− {formatearDinero(totales.devolucionesCentavos)}</dd>
          </div>
        )}
        {totales.devolucionesEmpleadoCentavos > 0 && (
          <div className="caja-resumen__aparte">
            <dt>De esas, hechas por el empleado</dt>
            <dd>{formatearDinero(totales.devolucionesEmpleadoCentavos)}</dd>
          </div>
        )}
        <div className="caja-resumen__total">
          <dt>Efectivo esperado</dt>
          <dd>{formatearDinero(sesion.esperadoCentavos)}</dd>
        </div>
        {cerrada && sesion.contadoCentavos !== null && sesion.diferenciaCentavos !== null && (
          <>
            <div>
              <dt>Efectivo contado</dt>
              <dd>{formatearDinero(sesion.contadoCentavos)}</dd>
            </div>
            <div
              className={`caja-resumen__diferencia caja-diferencia--${sesion.diferenciaCentavos === 0 ? 'cero' : sesion.diferenciaCentavos > 0 ? 'sobra' : 'falta'}`}
            >
              <dt>Diferencia</dt>
              <dd>{textoDiferencia(sesion.diferenciaCentavos)}</dd>
            </div>
          </>
        )}
      </dl>
      {sesion.notaApertura && <p className="caja-resumen__nota">Apertura: {sesion.notaApertura}</p>}
      {sesion.notaCierre && <p className="caja-resumen__nota">Cierre: {sesion.notaCierre}</p>}
    </div>
  );
}
