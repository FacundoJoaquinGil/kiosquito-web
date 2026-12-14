/**
 * Formularios de movimientos de stock dentro del detalle de un producto:
 * ingreso de mercadería, ajuste y corrección. Cada uno llama a su servicio y
 * devuelve el producto actualizado; las reglas (stock suficiente, cantidades
 * enteras por unidad, motivo) las vuelve a controlar el proceso principal.
 */
import { useState, type FormEvent } from 'react';

import { cantidadEditable, formatearCantidad, parsearCantidad } from '../../../../shared/dinero';
import {
  MOTIVOS_AJUSTE,
  NOMBRE_MOVIMIENTO_STOCK,
  type MotivoAjuste,
  type MovimientoStock,
  type Producto,
} from '../../../../shared/modelos';
import { llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso, Campo, CampoSeleccion } from '../../../ui/Formulario';
import { fechaHoraCorta } from '../../../ui/texto';

interface PropsComunes {
  producto: Producto;
  alTerminar: (producto: Producto) => void;
  alCancelar: () => void;
}

function nombreUnidad(producto: Producto): string {
  return producto.unidadVenta === 'KG' ? 'kg' : 'unidades';
}

function errorDeCantidad(producto: Producto): string {
  return producto.unidadVenta === 'KG' ? 'Escribí los kilos, hasta 3 decimales (2,5).' : 'Escribí una cantidad entera.';
}

function useEnvio(alTerminar: (producto: Producto) => void) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function enviar(pedido: () => Promise<Producto>) {
    setEnviando(true);
    setError(null);
    try {
      alTerminar(await pedido());
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }
  return { enviando, error, setError, enviar };
}

function Botones({ enviando, texto, alCancelar }: { enviando: boolean; texto: string; alCancelar: () => void }) {
  return (
    <div className="stock-form__botones">
      <button type="button" className="boton boton--secundario boton--chico" onClick={alCancelar} disabled={enviando}>
        Cancelar
      </button>
      <button type="submit" className="boton boton--primario boton--chico" disabled={enviando}>
        {enviando ? 'Guardando…' : texto}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function FormularioIngreso({ producto, alTerminar, alCancelar }: PropsComunes) {
  const [cantidad, setCantidad] = useState('');
  const [nota, setNota] = useState('');
  const [errorCantidad, setErrorCantidad] = useState<string>();
  const { enviando, error, enviar } = useEnvio(alTerminar);

  function guardar(evento: FormEvent) {
    evento.preventDefault();
    const milesimas = parsearCantidad(cantidad, producto.unidadVenta);
    if (milesimas === null || milesimas <= 0) {
      setErrorCantidad(errorDeCantidad(producto));
      return;
    }
    void enviar(() =>
      llamar(window.kiosquito.stock.ingresar({ productoId: producto.id, cantidadMilesimas: milesimas, nota })),
    );
  }

  const milesimas = parsearCantidad(cantidad, producto.unidadVenta);
  return (
    <form className="stock-form" onSubmit={guardar} noValidate aria-label="Ingreso de mercadería">
      <h4>Ingreso de mercadería</h4>
      <div className="modal__grilla">
        <Campo
          etiqueta={`Cantidad que llegó (${nombreUnidad(producto)})`}
          obligatorio
          autoFocus
          inputMode="decimal"
          valor={cantidad}
          alCambiar={(v) => {
            setCantidad(v);
            setErrorCantidad(undefined);
          }}
          error={errorCantidad}
          ayuda={
            milesimas && milesimas > 0
              ? `Quedarán ${formatearCantidad(producto.stockMilesimas + milesimas, producto.unidadVenta)}.`
              : undefined
          }
        />
        <Campo etiqueta="Nota" maxLength={150} valor={nota} alCambiar={setNota} placeholder="Remito o proveedor" />
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Botones enviando={enviando} texto="Registrar ingreso" alCancelar={alCancelar} />
    </form>
  );
}

/* ------------------------------------------------------------------ */

type ModoAjuste = 'CONTEO' | 'RESTAR' | 'SUMAR';
const MOTIVOS_DIFERENCIA = (Object.keys(MOTIVOS_AJUSTE) as MotivoAjuste[]).filter((m) => m !== 'CONTEO') as Exclude<
  MotivoAjuste,
  'CONTEO'
>[];

export function FormularioAjuste({ producto, alTerminar, alCancelar }: PropsComunes) {
  const [modo, setModo] = useState<ModoAjuste>('CONTEO');
  const [cantidad, setCantidad] = useState('');
  const [motivo, setMotivo] = useState<Exclude<MotivoAjuste, 'CONTEO'>>('ROTURA_VENCIMIENTO');
  const [nota, setNota] = useState('');
  const [errores, setErrores] = useState<{ cantidad?: string; nota?: string }>({});
  const { enviando, error, enviar } = useEnvio(alTerminar);

  const milesimas = parsearCantidad(cantidad, producto.unidadVenta);
  const resultante =
    milesimas === null
      ? null
      : modo === 'CONTEO'
        ? milesimas
        : producto.stockMilesimas + (modo === 'SUMAR' ? milesimas : -milesimas);

  function guardar(evento: FormEvent) {
    evento.preventDefault();
    const encontrados: { cantidad?: string; nota?: string } = {};
    if (milesimas === null || (modo !== 'CONTEO' && milesimas === 0)) encontrados.cantidad = errorDeCantidad(producto);
    else if (resultante !== null && resultante < 0) encontrados.cantidad = 'No podés restar más de lo que hay.';
    if (modo !== 'CONTEO' && motivo === 'OTRO' && nota.trim() === '') encontrados.nota = 'Explicá el motivo.';
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0 || milesimas === null) return;
    void enviar(() =>
      llamar(
        window.kiosquito.stock.ajustar(
          modo === 'CONTEO'
            ? { modo: 'CONTEO', productoId: producto.id, stockRealMilesimas: milesimas, nota }
            : {
                modo: 'DIFERENCIA',
                productoId: producto.id,
                cantidadMilesimas: modo === 'SUMAR' ? milesimas : -milesimas,
                motivo,
                nota,
              },
        ),
      ),
    );
  }

  return (
    <form className="stock-form" onSubmit={guardar} noValidate aria-label="Ajuste de stock">
      <h4>Ajustar stock</h4>
      <div className="stock-form__modos" role="radiogroup" aria-label="Tipo de ajuste">
        {(
          [
            ['CONTEO', 'Conté el stock'],
            ['RESTAR', 'Restar'],
            ['SUMAR', 'Sumar'],
          ] as const
        ).map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            role="radio"
            aria-checked={modo === valor}
            className={`stock-form__modo${modo === valor ? ' stock-form__modo--activo' : ''}`}
            onClick={() => {
              setModo(valor);
              setErrores({});
            }}
          >
            {texto}
          </button>
        ))}
      </div>
      <div className="modal__grilla">
        <Campo
          etiqueta={
            modo === 'CONTEO' ? `Stock contado (${nombreUnidad(producto)})` : `Cantidad a ${modo === 'SUMAR' ? 'sumar' : 'restar'}`
          }
          obligatorio
          autoFocus
          inputMode="decimal"
          valor={cantidad}
          alCambiar={(v) => {
            setCantidad(v);
            setErrores({});
          }}
          error={errores.cantidad}
          ayuda={
            resultante !== null && resultante >= 0
              ? `Hay ${formatearCantidad(producto.stockMilesimas, producto.unidadVenta)}; quedarán ${formatearCantidad(resultante, producto.unidadVenta)}.`
              : `Hay ${formatearCantidad(producto.stockMilesimas, producto.unidadVenta)}.`
          }
        />
        {modo === 'CONTEO' ? (
          <Campo etiqueta="Nota" maxLength={150} valor={nota} alCambiar={setNota} placeholder="Inventario mensual" />
        ) : (
          <CampoSeleccion etiqueta="Motivo" obligatorio valor={motivo} alCambiar={(v) => setMotivo(v as typeof motivo)}>
            {MOTIVOS_DIFERENCIA.map((clave) => (
              <option key={clave} value={clave}>
                {MOTIVOS_AJUSTE[clave]}
              </option>
            ))}
          </CampoSeleccion>
        )}
        {modo !== 'CONTEO' && (
          <div className="modal__grilla-completa">
            <Campo
              etiqueta="Detalle"
              obligatorio={motivo === 'OTRO'}
              maxLength={150}
              valor={nota}
              alCambiar={(v) => {
                setNota(v);
                setErrores(({ nota: _quitado, ...resto }) => resto);
              }}
              error={errores.nota}
            />
          </div>
        )}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Botones enviando={enviando} texto="Guardar ajuste" alCancelar={alCancelar} />
    </form>
  );
}

/* ------------------------------------------------------------------ */

export function FormularioCorreccion({
  producto,
  movimiento,
  alTerminar,
  alCancelar,
}: PropsComunes & { movimiento: MovimientoStock }) {
  const efectiva = movimiento.cantidadEfectivaMilesimas ?? movimiento.cantidadMilesimas;
  const esIngreso = movimiento.tipo === 'INGRESO';
  const [cantidad, setCantidad] = useState(cantidadEditable(Math.abs(efectiva), producto.unidadVenta));
  const [signo, setSigno] = useState<1 | -1>(efectiva < 0 ? -1 : 1);
  const [motivo, setMotivo] = useState('');
  const [errores, setErrores] = useState<{ cantidad?: string; motivo?: string }>({});
  const { enviando, error, enviar } = useEnvio(alTerminar);

  function guardar(evento: FormEvent) {
    evento.preventDefault();
    const milesimas = parsearCantidad(cantidad, producto.unidadVenta);
    const encontrados: { cantidad?: string; motivo?: string } = {};
    if (milesimas === null) encontrados.cantidad = errorDeCantidad(producto);
    if (motivo.trim() === '') encontrados.motivo = 'Contá qué estaba mal.';
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0 || milesimas === null) return;
    void enviar(() =>
      llamar(
        window.kiosquito.stock.corregir({
          movimientoId: movimiento.id,
          cantidadCorrectaMilesimas: esIngreso ? milesimas : signo * milesimas,
          motivo,
        }),
      ),
    );
  }

  return (
    <form className="stock-form" onSubmit={guardar} noValidate aria-label="Corrección de movimiento">
      <h4>Corregir {NOMBRE_MOVIMIENTO_STOCK[movimiento.tipo].toLowerCase()}</h4>
      <p className="stock-form__detalle">
        Del {fechaHoraCorta(movimiento.fecha)}: {efectiva > 0 ? '+' : ''}
        {formatearCantidad(efectiva, producto.unidadVenta)}
        {movimiento.motivo ? ` · ${movimiento.motivo}` : ''}. El movimiento original no se modifica: se agrega una
        corrección por la diferencia.
      </p>
      <div className="modal__grilla">
        {!esIngreso && (
          <CampoSeleccion
            etiqueta="El ajuste debió"
            valor={String(signo)}
            alCambiar={(v) => setSigno(v === '-1' ? -1 : 1)}
          >
            <option value="-1">Restar</option>
            <option value="1">Sumar</option>
          </CampoSeleccion>
        )}
        <Campo
          etiqueta={`Cantidad correcta (${nombreUnidad(producto)})`}
          obligatorio
          autoFocus
          inputMode="decimal"
          valor={cantidad}
          alCambiar={(v) => {
            setCantidad(v);
            setErrores(({ cantidad: _quitado, ...resto }) => resto);
          }}
          error={errores.cantidad}
          ayuda={esIngreso ? '0 anula el ingreso.' : undefined}
        />
        <div className="modal__grilla-completa">
          <Campo
            etiqueta="Motivo de la corrección"
            obligatorio
            maxLength={150}
            valor={motivo}
            alCambiar={(v) => {
              setMotivo(v);
              setErrores(({ motivo: _quitado, ...resto }) => resto);
            }}
            error={errores.motivo}
            placeholder="Se cargaron 10 y llegaron 8"
          />
        </div>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <Botones enviando={enviando} texto="Guardar corrección" alCancelar={alCancelar} />
    </form>
  );
}
