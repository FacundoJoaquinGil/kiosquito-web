/**
 * Cancelación o devolución de una venta (solo el propietario).
 * Cancelar anula todo. Devolver permite elegir cantidades por producto y si la mercadería
 * vuelve al stock. El importe se muestra antes de confirmar con la misma regla que usa el
 * proceso principal; en efectivo sale de la caja, en tarjeta o transferencia se indica si
 * el dinero ya se le devolvió al cliente.
 */
import { useState, type FormEvent } from 'react';

import type { ResultadoDevolucion } from '../../../../shared/contratos';
import { cantidadDevolvible, importeADevolver } from '../../../../shared/devoluciones';
import { cantidadEditable, formatearCantidad, formatearDinero, parsearCantidad } from '../../../../shared/dinero';
import { NOMBRE_METODO_PAGO, type Venta } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso, Campo, CasillaVerificacion } from '../../../ui/Formulario';
import { generarClave } from '../../venta/escaneo';

interface Props {
  venta: Venta;
  tipo: 'CANCELACION' | 'DEVOLUCION';
  alCancelar: () => void;
  alTerminar: (resultado: ResultadoDevolucion) => void;
}

interface Fila {
  cantidad: string;
  reponer: boolean;
}

export default function FormularioDevolucion({ venta, tipo, alCancelar, alTerminar }: Props) {
  const cancelacion = tipo === 'CANCELACION';
  const efectivo = venta.metodoPago === 'EFECTIVO';
  const devolvibles = venta.items.filter((item) => cantidadDevolvible(item) > 0);
  const [clave] = useState(generarClave);
  const [filas, setFilas] = useState<Record<number, Fila>>(() =>
    Object.fromEntries(devolvibles.map((item) => [item.id, { cantidad: '', reponer: true }])),
  );
  const [motivo, setMotivo] = useState('');
  const [entregado, setEntregado] = useState(false);
  const [errores, setErrores] = useState<{ motivo?: string; items?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const pedidos = devolvibles.flatMap((item) => {
    const fila = filas[item.id];
    if (!fila || fila.cantidad.trim() === '') return [];
    const cantidad = parsearCantidad(fila.cantidad, item.unidad);
    return [{ item, cantidad, reponer: fila.reponer }];
  });
  const invalidos = pedidos.filter(({ item, cantidad }) => cantidad === null || cantidad <= 0 || cantidad > cantidadDevolvible(item));
  const importe = cancelacion
    ? venta.totalCentavos
    : pedidos.reduce((suma, { item, cantidad }) => suma + (cantidad && cantidad > 0 ? importeADevolver(item, Math.min(cantidad, cantidadDevolvible(item))) : 0), 0);

  function cambiar(id: number, cambio: Partial<Fila>) {
    setFilas((actuales) => ({ ...actuales, [id]: { ...actuales[id]!, ...cambio } }));
    setErrores(({ items: _quitado, ...resto }) => resto);
  }

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    const encontrados: { motivo?: string; items?: string } = {};
    if (motivo.trim() === '') encontrados.motivo = 'Contá por qué se devuelve.';
    if (!cancelacion) {
      if (pedidos.length === 0) encontrados.items = 'Indicá cuánto se devuelve de al menos un producto.';
      else if (invalidos.length > 0) encontrados.items = 'Revisá las cantidades: no pueden superar lo que queda por devolver.';
    }
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0) return;

    setEnviando(true);
    setError(null);
    try {
      const resultado = await llamar(
        window.kiosquito.devoluciones.registrar(
          cancelacion
            ? { tipo: 'CANCELACION', claveIdempotencia: clave, ventaId: venta.id, motivo, reintegroEntregado: entregado }
            : {
                tipo: 'DEVOLUCION',
                claveIdempotencia: clave,
                ventaId: venta.id,
                motivo,
                reintegroEntregado: entregado,
                items: pedidos.map(({ item, cantidad, reponer }) => ({
                  itemVentaId: item.id,
                  cantidadMilesimas: cantidad!,
                  reponerStock: reponer,
                })),
              },
        ),
      );
      alTerminar(resultado);
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="devolucion-form" onSubmit={(e) => void confirmar(e)} noValidate aria-label={cancelacion ? 'Cancelar venta' : 'Devolución'}>
      <h3>{cancelacion ? `Cancelar la venta #${venta.numero}` : 'Registrar devolución'}</h3>
      {cancelacion ? (
        <p className="devolucion-form__detalle">Todos los productos vuelven al stock y se reintegra el total de la venta.</p>
      ) : (
        <table className="devolucion-form__tabla">
          <thead>
            <tr>
              <th>Producto</th>
              <th>Puede devolver</th>
              <th>Devolver</th>
              <th>Vuelve al stock</th>
            </tr>
          </thead>
          <tbody>
            {devolvibles.map((item) => {
              const fila = filas[item.id]!;
              const restante = cantidadDevolvible(item);
              return (
                <tr key={item.id}>
                  <td>{item.nombre}</td>
                  <td>{formatearCantidad(restante, item.unidad)}</td>
                  <td>
                    <div className="devolucion-form__cantidad">
                      <input
                        className="campo__entrada"
                        inputMode="decimal"
                        aria-label={`Cantidad de ${item.nombre} a devolver`}
                        placeholder={item.unidad === 'KG' ? 'kg' : '0'}
                        value={fila.cantidad}
                        onChange={(e) => cambiar(item.id, { cantidad: e.target.value })}
                      />
                      <button
                        type="button"
                        className="boton boton--enlace"
                        onClick={() => cambiar(item.id, { cantidad: cantidadEditable(restante, item.unidad) })}
                      >
                        Todo
                      </button>
                    </div>
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      className="devolucion-form__casilla"
                      aria-label={`${item.nombre} vuelve al stock`}
                      checked={fila.reponer}
                      onChange={(e) => cambiar(item.id, { reponer: e.target.checked })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {errores.items && <p className="campo__error">{errores.items}</p>}

      <Campo
        etiqueta="Motivo"
        obligatorio
        autoFocus={cancelacion}
        maxLength={150}
        valor={motivo}
        alCambiar={(v) => {
          setMotivo(v);
          setErrores(({ motivo: _quitado, ...resto }) => resto);
        }}
        error={errores.motivo}
        placeholder={cancelacion ? 'Se cobró dos veces' : 'Producto vencido'}
      />

      <div className="devolucion-form__importe">
        <span>Reintegro ({NOMBRE_METODO_PAGO[venta.metodoPago]})</span>
        <strong>{formatearDinero(importe)}</strong>
      </div>

      {efectivo ? (
        <Aviso tipo="info">El reintegro sale de la caja abierta: se registra como egreso de efectivo.</Aviso>
      ) : (
        <CasillaVerificacion
          etiqueta={`Ya le devolví el dinero por ${NOMBRE_METODO_PAGO[venta.metodoPago].toLowerCase()}`}
          detalle="Si todavía no, queda como reintegro pendiente y lo marcás cuando se haga."
          marcada={entregado}
          alCambiar={setEntregado}
        />
      )}

      {error && <Aviso tipo="error">{error}</Aviso>}

      <div className="devolucion-form__botones">
        <button type="button" className="boton boton--secundario boton--chico" onClick={alCancelar} disabled={enviando}>
          Volver
        </button>
        <button type="submit" className={`boton boton--chico ${cancelacion ? 'boton--peligro' : 'boton--primario'}`} disabled={enviando}>
          {enviando ? 'Registrando…' : cancelacion ? 'Cancelar venta' : 'Registrar devolución'}
        </button>
      </div>
    </form>
  );
}
