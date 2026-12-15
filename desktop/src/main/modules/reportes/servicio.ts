/**
 * Estadísticas básicas del MVP (solo el propietario): cifras y tablas de un período.
 * Los gráficos y las comparaciones entre períodos son de Premium.
 *
 * Criterio, el mismo que el resumen del día: las ventas cuentan el día en que se hicieron
 * y las cancelaciones y devoluciones, el día en que se registraron. Así ningún período ya
 * cerrado cambia después, y neto = bruto − devuelto, tanto en total como por medio de pago
 * y por día.
 */
import type { EntradaValidada } from '../../../shared/contratos';
import { METODOS_PAGO, type EstadisticasPeriodo, type TotalesMetodo, type VentasDelDia } from '../../../shared/modelos';
import type { RepositorioReportes } from './repositorio';

const MAS_VENDIDOS = 10;

function inicioDelDia(fecha: string): Date {
  const [anio, mes, dia] = fecha.split('-').map(Number) as [number, number, number];
  return new Date(anio, mes - 1, dia);
}

/** Día local de la PC (AAAA-MM-DD) de una fecha ISO. */
export function diaLocal(fechaIso: string): string {
  const fecha = new Date(fechaIso);
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

export class ServicioReportes {
  constructor(private readonly repositorio: RepositorioReportes) {}

  periodo(entrada: EntradaValidada<'reportes:periodo'>): EstadisticasPeriodo {
    const inicio = inicioDelDia(entrada.desde);
    const fin = inicioDelDia(entrada.hasta);
    fin.setDate(fin.getDate() + 1);
    const desde = inicio.toISOString();
    const hasta = fin.toISOString();

    const porMetodo = Object.fromEntries(
      METODOS_PAGO.map((m) => [m, { brutoCentavos: 0, devueltoCentavos: 0, netoCentavos: 0 }]),
    ) as Record<(typeof METODOS_PAGO)[number], TotalesMetodo>;

    // Un casillero por día del período, aunque no haya ventas.
    const dias = new Map<string, VentasDelDia>();
    for (const dia = new Date(inicio); dia < fin; dia.setDate(dia.getDate() + 1)) {
      const clave = diaLocal(dia.toISOString());
      dias.set(clave, { fecha: clave, cantidadVentas: 0, netoCentavos: 0 });
    }

    let cantidadVentas = 0;
    let cantidadCanceladas = 0;
    for (const venta of this.repositorio.ventas(desde, hasta)) {
      porMetodo[venta.metodo_pago].brutoCentavos += venta.total_centavos;
      const dia = dias.get(diaLocal(venta.creado_en));
      if (dia) dia.netoCentavos += venta.total_centavos;
      if (venta.estado === 'CANCELADA') cantidadCanceladas++;
      else {
        cantidadVentas++;
        if (dia) dia.cantidadVentas++;
      }
    }

    const devoluciones = this.repositorio.devoluciones(desde, hasta);
    let devolucionesEmpleadoCentavos = 0;
    for (const devolucion of devoluciones) {
      porMetodo[devolucion.metodo_pago].devueltoCentavos += devolucion.importe_centavos;
      const dia = dias.get(diaLocal(devolucion.creado_en));
      if (dia) dia.netoCentavos -= devolucion.importe_centavos;
      if (devolucion.rol === 'EMPLOYEE') devolucionesEmpleadoCentavos += devolucion.importe_centavos;
    }

    let brutoCentavos = 0;
    let devueltoCentavos = 0;
    for (const metodo of METODOS_PAGO) {
      const totales = porMetodo[metodo];
      totales.netoCentavos = totales.brutoCentavos - totales.devueltoCentavos;
      brutoCentavos += totales.brutoCentavos;
      devueltoCentavos += totales.devueltoCentavos;
    }
    const netoCentavos = brutoCentavos - devueltoCentavos;
    const cierres = this.repositorio.cierres(desde, hasta);

    return {
      desde: entrada.desde,
      hasta: entrada.hasta,
      brutoCentavos,
      devueltoCentavos,
      netoCentavos,
      cantidadVentas,
      cantidadCanceladas,
      cantidadDevoluciones: devoluciones.length,
      ticketPromedioCentavos: cantidadVentas === 0 ? 0 : Math.round(netoCentavos / cantidadVentas),
      porMetodo,
      porDia: [...dias.values()],
      masVendidos: this.repositorio.masVendidos(desde, hasta, MAS_VENDIDOS).map((fila) => ({
        productoId: fila.producto_id,
        nombre: fila.nombre,
        unidad: fila.unidad,
        cantidadMilesimas: fila.cantidad,
        importeCentavos: fila.importe,
      })),
      caja: {
        cierres: cierres.cierres,
        diferenciaCentavos: cierres.diferencia,
        faltantesCentavos: cierres.faltantes,
        sobrantesCentavos: cierres.sobrantes,
      },
      devolucionesEmpleadoCentavos,
    };
  }
}
