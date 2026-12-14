/**
 * Alta y edición de un producto (solo el propietario).
 * Precio y cantidades se escriben como en Argentina ("1.800,50", "2,5" kg) y se
 * convierten a centavos y milésimas antes de enviarse. El stock solo se carga al
 * crear (stock inicial); después cambia con ingresos y ajustes.
 */
import { useState, type FormEvent } from 'react';

import {
  cantidadEditable,
  importeEditable,
  parsearCantidad,
  parsearImporte,
  type UnidadVenta,
} from '../../../../shared/dinero';
import type { Categoria, Producto } from '../../../../shared/modelos';
import { ErrorApi, llamar, mensajeDeError } from '../../../api/llamar';
import { Aviso, Campo, CampoSeleccion, CasillaVerificacion } from '../../../ui/Formulario';
import Modal from '../../../ui/Modal';

interface Props {
  /** Sin producto: alta. Con producto: edición. */
  producto?: Producto;
  categorias: Categoria[];
  alCerrar: () => void;
  alGuardar: (producto: Producto) => void;
  alCambiarCategorias: () => void;
}

interface Formulario {
  nombre: string;
  codigo: string;
  descripcion: string;
  categoriaId: string;
  unidadVenta: UnidadVenta;
  precio: string;
  stockInicial: string;
  stockMinimo: string;
  activo: boolean;
}

type Errores = Partial<Record<keyof Formulario | 'nuevaCategoria', string>>;

const NUEVA_CATEGORIA = 'nueva';

function formularioInicial(producto?: Producto): Formulario {
  return {
    nombre: producto?.nombre ?? '',
    codigo: producto?.codigo ?? '',
    descripcion: producto?.descripcion ?? '',
    categoriaId: producto?.categoriaId != null ? String(producto.categoriaId) : '',
    unidadVenta: producto?.unidadVenta ?? 'UNIDAD',
    precio: producto ? importeEditable(producto.precioCentavos) : '',
    stockInicial: '',
    stockMinimo:
      producto?.stockMinimoMilesimas != null ? cantidadEditable(producto.stockMinimoMilesimas, producto.unidadVenta) : '',
    activo: producto?.activo ?? true,
  };
}

/** Errores del servicio que corresponden a un campo puntual. */
const CAMPO_DE_ERROR: Partial<Record<string, keyof Formulario>> = {
  CODIGO_DUPLICADO: 'codigo',
  UNIDAD_CON_HISTORIAL: 'unidadVenta',
  CANTIDAD_INVALIDA: 'stockInicial',
};

export default function ModalProducto({ producto, categorias, alCerrar, alGuardar, alCambiarCategorias }: Props) {
  const edicion = producto !== undefined;
  const [formulario, setFormulario] = useState<Formulario>(() => formularioInicial(producto));
  const [nuevaCategoria, setNuevaCategoria] = useState('');
  const [errores, setErrores] = useState<Errores>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const porKilo = formulario.unidadVenta === 'KG';
  const unidadTexto = porKilo ? 'kg' : 'unidades';

  function cambiar<K extends keyof Formulario>(campo: K, valor: Formulario[K]) {
    setFormulario((actual) => ({ ...actual, [campo]: valor }));
    setErrores(({ [campo]: _quitado, ...resto }) => resto);
    setError(null);
  }

  function validar(): { errores: Errores; precio: number | null; inicial: number | null; minimo: number | null } {
    const encontrados: Errores = {};
    if (formulario.nombre.trim() === '') encontrados.nombre = 'Escribí el nombre del producto.';
    const precio = parsearImporte(formulario.precio);
    if (precio === null || precio <= 0) encontrados.precio = 'Escribí un precio mayor a cero (por ejemplo 1800 o 1800,50).';
    const inicial = formulario.stockInicial.trim() === '' ? 0 : parsearCantidad(formulario.stockInicial, formulario.unidadVenta);
    if (!edicion && inicial === null) {
      encontrados.stockInicial = porKilo ? 'Escribí los kilos, hasta 3 decimales (2,5).' : 'Escribí una cantidad entera.';
    }
    const minimo = formulario.stockMinimo.trim() === '' ? null : parsearCantidad(formulario.stockMinimo, formulario.unidadVenta);
    if (formulario.stockMinimo.trim() !== '' && minimo === null) {
      encontrados.stockMinimo = porKilo ? 'Escribí los kilos, hasta 3 decimales.' : 'Escribí una cantidad entera.';
    }
    if (formulario.categoriaId === NUEVA_CATEGORIA && nuevaCategoria.trim() === '') {
      encontrados.nuevaCategoria = 'Escribí el nombre de la categoría.';
    }
    return { errores: encontrados, precio, inicial, minimo };
  }

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    const { errores: encontrados, precio, inicial, minimo } = validar();
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0 || precio === null) return;

    setGuardando(true);
    setError(null);
    try {
      let categoriaId = formulario.categoriaId === '' ? null : Number(formulario.categoriaId);
      if (formulario.categoriaId === NUEVA_CATEGORIA) {
        const creada = await llamar(window.kiosquito.categorias.crear({ nombre: nuevaCategoria }));
        categoriaId = creada.id;
        setFormulario((actual) => ({ ...actual, categoriaId: String(creada.id) }));
        setNuevaCategoria('');
        alCambiarCategorias();
      }
      const comunes = {
        nombre: formulario.nombre,
        codigo: formulario.codigo,
        descripcion: formulario.descripcion,
        categoriaId,
        unidadVenta: formulario.unidadVenta,
        precioCentavos: precio,
        stockMinimoMilesimas: minimo,
      };
      const guardado = edicion
        ? await llamar(window.kiosquito.productos.actualizar({ ...comunes, id: producto.id, activo: formulario.activo }))
        : await llamar(window.kiosquito.productos.crear({ ...comunes, stockInicialMilesimas: inicial ?? 0 }));
      alGuardar(guardado);
    } catch (problema) {
      const campo = problema instanceof ErrorApi ? CAMPO_DE_ERROR[problema.codigo] : undefined;
      if (campo) setErrores({ [campo]: problema instanceof Error ? problema.message : '' });
      else if (problema instanceof ErrorApi && problema.codigo === 'NOMBRE_DUPLICADO') {
        setErrores({ nuevaCategoria: problema.message });
      } else setError(mensajeDeError(problema));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal
      etiqueta="Inventario"
      titulo={edicion ? 'Editar producto' : 'Nuevo producto'}
      ancho="amplio"
      alCerrar={alCerrar}
      pie={
        <>
          {error && <Aviso tipo="error">{error}</Aviso>}
          <button type="button" className="boton boton--secundario" onClick={alCerrar} disabled={guardando}>
            Cancelar
          </button>
          <button type="submit" form="formulario-producto" className="boton boton--primario" disabled={guardando}>
            {guardando ? 'Guardando…' : edicion ? 'Guardar cambios' : 'Guardar producto'}
          </button>
        </>
      }
    >
      <form id="formulario-producto" className="modal__grilla" onSubmit={(e) => void guardar(e)} noValidate>
        <div className="modal__grilla-completa">
          <Campo
            etiqueta="Nombre del producto"
            obligatorio
            autoFocus
            maxLength={80}
            valor={formulario.nombre}
            alCambiar={(v) => cambiar('nombre', v)}
            error={errores.nombre}
            placeholder="Alfajor triple chocolate"
          />
        </div>
        <Campo
          etiqueta="Código"
          maxLength={32}
          valor={formulario.codigo}
          alCambiar={(v) => cambiar('codigo', v.replace(/\s/g, ''))}
          error={errores.codigo}
          ayuda={edicion ? 'Código de barras o interno.' : 'Escaneá el código de barras o dejalo vacío para generar uno.'}
          placeholder="7790040123456"
        />
        <CampoSeleccion
          etiqueta="Se vende por"
          valor={formulario.unidadVenta}
          alCambiar={(v) => cambiar('unidadVenta', v as UnidadVenta)}
          error={errores.unidadVenta}
          ayuda={porKilo ? 'Al vender se pide el peso en gramos.' : undefined}
        >
          <option value="UNIDAD">Unidad</option>
          <option value="KG">Kilo (producto suelto)</option>
        </CampoSeleccion>
        <CampoSeleccion
          etiqueta="Categoría"
          valor={formulario.categoriaId}
          alCambiar={(v) => cambiar('categoriaId', v)}
        >
          <option value="">Sin categoría</option>
          {categorias.map((categoria) => (
            <option key={categoria.id} value={categoria.id}>
              {categoria.nombre}
            </option>
          ))}
          <option value={NUEVA_CATEGORIA}>+ Nueva categoría…</option>
        </CampoSeleccion>
        <Campo
          etiqueta={porKilo ? 'Precio por kilo ($)' : 'Precio de venta ($)'}
          obligatorio
          inputMode="decimal"
          valor={formulario.precio}
          alCambiar={(v) => cambiar('precio', v)}
          error={errores.precio}
          placeholder="1800"
        />
        {formulario.categoriaId === NUEVA_CATEGORIA && (
          <div className="modal__grilla-completa">
            <Campo
              etiqueta="Nombre de la nueva categoría"
              obligatorio
              autoFocus
              maxLength={40}
              valor={nuevaCategoria}
              alCambiar={(v) => {
                setNuevaCategoria(v);
                setErrores(({ nuevaCategoria: _quitado, ...resto }) => resto);
              }}
              error={errores.nuevaCategoria}
              ayuda="Se crea al guardar el producto."
              placeholder="Golosinas"
            />
          </div>
        )}
        {edicion ? (
          <Campo
            etiqueta={`Stock actual (${unidadTexto})`}
            disabled
            valor={cantidadEditable(producto.stockMilesimas, producto.unidadVenta)}
            alCambiar={() => undefined}
            ayuda="Cambia con ingresos y ajustes, desde el detalle."
          />
        ) : (
          <Campo
            etiqueta={`Stock inicial (${unidadTexto})`}
            inputMode="decimal"
            valor={formulario.stockInicial}
            alCambiar={(v) => cambiar('stockInicial', v)}
            error={errores.stockInicial}
            ayuda="Queda registrado como el primer ingreso."
            placeholder="0"
          />
        )}
        <Campo
          etiqueta={`Stock mínimo (${unidadTexto})`}
          inputMode="decimal"
          valor={formulario.stockMinimo}
          alCambiar={(v) => cambiar('stockMinimo', v)}
          error={errores.stockMinimo}
          ayuda="Avisa «stock bajo» al llegar a esta cantidad."
          placeholder={porKilo ? '0,5' : '5'}
        />
        <div className="modal__grilla-completa">
          <Campo
            etiqueta="Descripción"
            maxLength={200}
            valor={formulario.descripcion}
            alCambiar={(v) => cambiar('descripcion', v)}
            placeholder="Detalle opcional"
          />
        </div>
        {edicion && (
          <div className="modal__grilla-completa">
            <CasillaVerificacion
              etiqueta="Disponible para la venta"
              detalle="Si lo desmarcás, el producto sigue en el stock pero no aparece al vender."
              marcada={formulario.activo}
              alCambiar={(v) => cambiar('activo', v)}
            />
          </div>
        )}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
