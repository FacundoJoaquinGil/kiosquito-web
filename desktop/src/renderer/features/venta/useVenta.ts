/**
 * Estado de la pantalla de venta: catálogo, búsqueda, carrito, peso de productos por kilo,
 * cobro y confirmación. La venta se registra con una clave de idempotencia que se renueva
 * solo después de una venta exitosa: un doble Enter o un reintento no la duplica.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { formatearCantidad } from '../../../shared/dinero';
import type { MetodoPago, Producto, SesionCaja, Venta } from '../../../shared/modelos';
import { listarProductos } from '../../api/fuentes';
import { ErrorApi, llamar, mensajeDeError } from '../../api/llamar';
import { registrarTiempo } from '../../api/medicion';
import { useDatos } from '../../api/useDatos';
import { coincide } from '../../ui/texto';
import { actualizarLineas, cantidadArticulos, disponibleParaAgregar, reducirCarrito, totalCarrito } from './carrito';
import { generarClave, interpretarEntrada, productoParaEnter } from './escaneo';

export const TODAS = 'Todas';

const consultarCaja = () => llamar(window.kiosquito.caja.estado());

/** Errores tras los que conviene releer productos (precio o stock cambiaron). */
const RECARGAR_PRODUCTOS = new Set(['PRECIO_CAMBIADO', 'STOCK_INSUFICIENTE', 'PRODUCTO_NO_DISPONIBLE']);

export function useVenta() {
  const catalogo = useDatos<Producto[]>(listarProductos, []);
  const caja = useDatos<{ sesion: SesionCaja | null }>(consultarCaja, { sesion: null });
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState(TODAS);
  const [lineas, despachar] = useReducer(reducirCarrito, []);
  const [ultimoId, setUltimoId] = useState<number | null>(null);
  const [pesando, setPesando] = useState<Producto | null>(null);
  const [cobrando, setCobrando] = useState(false);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [pagaCon, setPagaCon] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorCobro, setErrorCobro] = useState<string | null>(null);
  const [ultimaVenta, setUltimaVenta] = useState<Venta | null>(null);
  const [clave, setClave] = useState(generarClave);

  const productos = catalogo.datos;
  const disponibles = useMemo(() => productos.filter((p) => p.activo && !p.eliminado), [productos]);

  // Al releer el catálogo, las líneas del carrito toman el precio y el stock actuales.
  const carrito = useMemo(() => actualizarLineas(lineas, new Map(productos.map((p) => [p.id, p]))), [lineas, productos]);

  const categorias = useMemo(() => {
    const nombres = new Set<string>();
    for (const producto of disponibles) if (producto.categoria) nombres.add(producto.categoria);
    return [TODAS, ...[...nombres].sort((a, b) => a.localeCompare(b, 'es'))];
  }, [disponibles]);

  const termino = interpretarEntrada(busqueda).termino;
  const productosFiltrados = useMemo(
    () =>
      disponibles.filter(
        (producto) => (categoria === TODAS || producto.categoria === categoria) && coincide(termino, producto.nombre, producto.codigo),
      ),
    [disponibles, termino, categoria],
  );

  // Compilación de medición: tiempo desde que se escribe en la búsqueda hasta que se ven los resultados.
  const marcaBusqueda = useRef<number | null>(null);
  useEffect(() => {
    const desde = marcaBusqueda.current;
    if (desde === null) return;
    marcaBusqueda.current = null;
    requestAnimationFrame(() => registrarTiempo('busqueda', performance.now() - desde));
  }, [productosFiltrados]);

  /** Agrega un producto. Los productos por kilo piden el peso antes. */
  const agregar = useCallback(
    (producto: Producto, cantidadMilesimas?: number) => {
      setUltimaVenta(null);
      setErrorCobro(null);
      if (producto.unidadVenta === 'KG' && cantidadMilesimas === undefined) {
        setPesando(producto);
        return;
      }
      const cantidad = cantidadMilesimas ?? 1000;
      const disponible = disponibleParaAgregar(carrito, producto);
      if (cantidad > disponible) {
        setAviso(
          disponible <= 0
            ? `No hay más stock de «${producto.nombre}».`
            : `De «${producto.nombre}» solo quedan ${formatearCantidad(disponible, producto.unidadVenta)} disponibles.`,
        );
        return;
      }
      setAviso(null);
      despachar({ tipo: 'agregar', producto, cantidadMilesimas: cantidad });
      setUltimoId(producto.id);
    },
    [carrito],
  );

  /** Enter en el buscador: código del lector, "N*código" o único resultado. */
  const confirmarBusqueda = useCallback(() => {
    const { multiplicador, termino: buscado } = interpretarEntrada(busqueda);
    const producto = productoParaEnter(disponibles, buscado);
    if (!producto) {
      if (buscado !== '') setAviso(`No se encontró «${buscado}». Revisá el código o elegí el producto de la lista.`);
      return;
    }
    agregar(producto, producto.unidadVenta === 'KG' ? undefined : multiplicador * 1000);
    setBusqueda('');
  }, [agregar, busqueda, disponibles]);

  /** + y − desde el teclado: cambian la cantidad del último producto agregado (por unidad). */
  const cambiarUltimo = useCallback(
    (sentido: 1 | -1) => {
      const linea = carrito.find((l) => l.producto.id === ultimoId);
      if (!linea || linea.producto.unidadVenta === 'KG') return;
      if (sentido === 1) agregar(linea.producto, 1000);
      else despachar({ tipo: 'disminuir', id: linea.producto.id });
    },
    [agregar, carrito, ultimoId],
  );

  const cajaAbierta = caja.datos.sesion !== null;
  const total = totalCarrito(carrito);

  const abrirCobro = useCallback(() => {
    if (carrito.length === 0) return;
    if (!cajaAbierta) {
      setAviso('La caja está cerrada: abrila para poder cobrar.');
      return;
    }
    setErrorCobro(null);
    setCobrando(true);
  }, [cajaAbierta, carrito.length]);

  const cancelarVenta = useCallback(() => {
    despachar({ tipo: 'vaciar' });
    setMetodoPago('EFECTIVO');
    setPagaCon('');
    setCobrando(false);
    setAviso(null);
    setErrorCobro(null);
  }, []);

  const confirmarVenta = useCallback(
    async (pagaConCentavos: number | null) => {
      if (enviando || carrito.length === 0) return;
      setEnviando(true);
      setErrorCobro(null);
      try {
        const venta = await llamar(
          window.kiosquito.ventas.registrar({
            claveIdempotencia: clave,
            items: carrito.map((l) => ({ productoId: l.producto.id, cantidadMilesimas: l.cantidadMilesimas })),
            metodoPago,
            pagaConCentavos: metodoPago === 'EFECTIVO' ? pagaConCentavos : null,
            totalEsperadoCentavos: total,
          }),
        );
        setUltimaVenta(venta);
        setClave(generarClave());
        despachar({ tipo: 'vaciar' });
        setCobrando(false);
        setMetodoPago('EFECTIVO');
        setPagaCon('');
        setAviso(null);
        catalogo.recargar();
        caja.recargar();
      } catch (problema) {
        setErrorCobro(mensajeDeError(problema));
        if (problema instanceof ErrorApi) {
          if (RECARGAR_PRODUCTOS.has(problema.codigo)) catalogo.recargar();
          if (problema.codigo === 'CAJA_CERRADA') caja.recargar();
        }
      } finally {
        setEnviando(false);
      }
    },
    [caja, carrito, catalogo, clave, enviando, metodoPago, total],
  );

  return {
    cargando: catalogo.cargando,
    catalogoVacio: !catalogo.cargando && disponibles.length === 0,
    errorCatalogo: catalogo.error,
    busqueda,
    setBusqueda: (valor: string) => {
      marcaBusqueda.current = performance.now();
      setBusqueda(valor);
      setAviso(null);
    },
    categoria,
    setCategoria,
    categorias,
    productosFiltrados,
    carrito,
    despachar,
    agregar,
    confirmarBusqueda,
    cambiarUltimo,
    pesando,
    setPesando,
    total,
    articulos: cantidadArticulos(carrito),
    cajaAbierta,
    cajaCargando: caja.cargando,
    recargarCaja: caja.recargar,
    cobrando,
    abrirCobro,
    cerrarCobro: () => setCobrando(false),
    metodoPago,
    setMetodoPago,
    pagaCon,
    setPagaCon,
    enviando,
    confirmarVenta,
    errorCobro,
    aviso,
    setAviso,
    ultimaVenta,
    cancelarVenta,
  };
}
