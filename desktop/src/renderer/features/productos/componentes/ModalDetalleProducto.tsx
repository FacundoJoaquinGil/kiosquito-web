/**
 * Detalle de un producto: datos, stock, acciones y su historial de movimientos.
 * Empleado: consulta e ingresa mercadería. Propietario: además edita, ajusta,
 * corrige movimientos y da de baja o restaura.
 */
import { useState } from 'react';

import type { Rol } from '../../../../shared/contratos';
import { formatearCantidad, formatearDinero } from '../../../../shared/dinero';
import type { MovimientoStock, Producto } from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import ConfirmacionAccion from '../../../ui/ConfirmacionAccion';
import { Aviso } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';
import { estaSinStock, obtenerEstadoStock } from '../estadoStock';
import { FormularioAjuste, FormularioCorreccion, FormularioIngreso } from './FormulariosStock';
import HistorialMovimientos from './HistorialMovimientos';
import '../estilos/ModalDetalleProducto.css';

type Accion = null | 'ingreso' | 'ajuste' | 'baja' | { corregir: MovimientoStock };

interface Props {
  producto: Producto;
  rol: Rol;
  desdeReposicion: boolean;
  alCerrar: () => void;
  alEditar: (producto: Producto) => void;
  /** Se llama tras cada cambio para que la lista se actualice. */
  alCambiar: () => void;
}

export default function ModalDetalleProducto({ producto: inicial, rol, desdeReposicion, alCerrar, alEditar, alCambiar }: Props) {
  const [producto, setProducto] = useState(inicial);
  const [accion, setAccion] = useState<Accion>(null);
  const [version, setVersion] = useState(0);
  const [aviso, setAviso] = useState<{ tipo: 'exito' | 'error'; texto: string } | null>(null);
  const propietario = rol === 'OWNER';
  const cantidad = (milesimas: number) => formatearCantidad(milesimas, producto.unidadVenta);
  const minimo = producto.stockMinimoMilesimas;
  const sinStock = estaSinStock(producto);
  const estado = obtenerEstadoStock(producto);

  function registrado(actualizado: Producto, texto: string) {
    setProducto(actualizado);
    setAccion(null);
    setVersion((v) => v + 1);
    setAviso({ tipo: 'exito', texto });
    alCambiar();
  }

  async function darDeBaja() {
    try {
      const { resultado } = await llamar(window.kiosquito.productos.eliminar({ id: producto.id }));
      alCambiar();
      if (resultado === 'ELIMINADO') {
        alCerrar();
        return;
      }
      setProducto({ ...producto, eliminado: true });
      setAccion(null);
      setAviso({ tipo: 'exito', texto: 'Producto dado de baja. Su historial se conserva y podés restaurarlo.' });
    } catch (problema) {
      setAccion(null);
      setAviso({ tipo: 'error', texto: mensajeDeError(problema) });
    }
  }

  async function restaurar() {
    try {
      registrado(await llamar(window.kiosquito.productos.restaurar({ id: producto.id })), 'Producto restaurado.');
    } catch (problema) {
      setAviso({ tipo: 'error', texto: mensajeDeError(problema) });
    }
  }

  const accionesDisponibles = accion === null;

  return (
    <Modal
      etiqueta="Detalle del producto"
      titulo={producto.nombre}
      ancho="amplio"
      alCerrar={alCerrar}
      pie={
        <button type="button" className="boton boton--primario" onClick={alCerrar}>
          Cerrar
        </button>
      }
    >
      {producto.eliminado && (
        <Aviso tipo="info">Este producto está dado de baja: no aparece al vender ni se puede mover su stock.</Aviso>
      )}
      {desdeReposicion && !producto.eliminado && minimo !== null && (
        <div className={`detalle-alerta-reposicion ${sinStock ? 'detalle-alerta-reposicion--danger' : ''}`}>
          <div className="detalle-alerta-reposicion-icono">!</div>
          <div className="detalle-alerta-reposicion-contenido">
            <strong>{sinStock ? 'Producto sin stock' : 'Producto necesita reposición'}</strong>
            <p>
              {sinStock
                ? `No hay stock disponible. El mínimo configurado es ${cantidad(minimo)}.`
                : `Hay ${cantidad(producto.stockMilesimas)} y el mínimo es ${cantidad(minimo)}.`}
            </p>
          </div>
        </div>
      )}

      <section className="detalle-seccion">
        <div className="detalle-grid">
          <div className="detalle-dato detalle-dato--destacado">
            <span>Stock actual</span>
            <strong className={`detalle-stock detalle-stock--${estado.clase}`}>{cantidad(producto.stockMilesimas)}</strong>
          </div>
          <div className="detalle-dato">
            <span>Precio de venta</span>
            <strong>
              {formatearDinero(producto.precioCentavos)}
              {producto.unidadVenta === 'KG' ? ' / kg' : ''}
            </strong>
          </div>
          <div className="detalle-dato">
            <span>Stock mínimo</span>
            <strong>{minimo === null ? 'Sin aviso' : cantidad(minimo)}</strong>
          </div>
          <div className="detalle-dato">
            <span>Código</span>
            <strong title={producto.codigo}>{producto.codigo}</strong>
          </div>
          <div className="detalle-dato">
            <span>Categoría</span>
            <strong>{producto.categoria ?? 'Sin categoría'}</strong>
          </div>
          <div className="detalle-dato">
            <span>Estado</span>
            <strong>{estado.texto}</strong>
          </div>
        </div>
        {producto.descripcion && (
          <div className="detalle-dato detalle-dato--descripcion">
            <span>Descripción</span>
            <strong>{producto.descripcion}</strong>
          </div>
        )}
      </section>

      {aviso && accionesDisponibles && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}

      {accionesDisponibles && (
        <div className="detalle-acciones">
          {producto.eliminado ? (
            propietario && (
              <button type="button" className="boton boton--primario boton--chico" onClick={() => void restaurar()}>
                Restaurar producto
              </button>
            )
          ) : (
            <>
              <button
                type="button"
                className="boton boton--primario boton--chico"
                onClick={() => {
                  setAviso(null);
                  setAccion('ingreso');
                }}
              >
                + Ingresar mercadería
              </button>
              {propietario && (
                <>
                  <button
                    type="button"
                    className="boton boton--secundario boton--chico"
                    onClick={() => {
                      setAviso(null);
                      setAccion('ajuste');
                    }}
                  >
                    Ajustar stock
                  </button>
                  <button type="button" className="boton boton--secundario boton--chico" onClick={() => alEditar(producto)}>
                    Editar datos y precio
                  </button>
                  <button
                    type="button"
                    className="boton boton--enlace detalle-acciones__baja"
                    onClick={() => {
                      setAviso(null);
                      setAccion('baja');
                    }}
                  >
                    Eliminar
                  </button>
                </>
              )}
            </>
          )}
        </div>
      )}

      {accion === 'ingreso' && (
        <FormularioIngreso
          producto={producto}
          alCancelar={() => setAccion(null)}
          alTerminar={(p) => registrado(p, 'Ingreso registrado.')}
        />
      )}
      {accion === 'ajuste' && (
        <FormularioAjuste
          producto={producto}
          alCancelar={() => setAccion(null)}
          alTerminar={(p) => registrado(p, 'Ajuste registrado.')}
        />
      )}
      {accion !== null && typeof accion === 'object' && (
        <FormularioCorreccion
          producto={producto}
          movimiento={accion.corregir}
          alCancelar={() => setAccion(null)}
          alTerminar={(p) => registrado(p, 'Corrección registrada.')}
        />
      )}
      {accion === 'baja' && (
        <ConfirmacionAccion
          titulo={`¿Eliminar «${producto.nombre}»?`}
          mensaje="Si nunca tuvo movimientos se borra. Si tiene historial, queda dado de baja: deja de aparecer, su historial se conserva y podés restaurarlo."
          textoCancelar="Volver"
          textoConfirmar="Eliminar"
          onCancelar={() => setAccion(null)}
          onConfirmar={() => void darDeBaja()}
        />
      )}

      <HistorialMovimientos
        producto={producto}
        version={version}
        puedeCorregir={propietario}
        alCorregir={(movimiento) => {
          setAviso(null);
          setAccion({ corregir: movimiento });
        }}
      />
    </Modal>
  );
}
