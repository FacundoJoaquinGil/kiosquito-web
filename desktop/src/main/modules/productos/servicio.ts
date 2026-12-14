/**
 * Categorías y productos: alta, edición, baja controlada y restauración.
 * El stock no se edita acá: solo cambia con movimientos (ver modules/stock).
 */
import type { EntradaValidada, Rol } from '../../../shared/contratos';
import { esCantidadValida, formatearCantidad } from '../../../shared/dinero';
import { ErrorDominio } from '../../../shared/errores';
import type { Categoria, Producto } from '../../../shared/modelos';
import type { DatosProducto, RepositorioProductos } from './repositorio';

export class ServicioProductos {
  constructor(
    private readonly repositorio: RepositorioProductos,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  private marca(): string {
    return this.ahora().toISOString();
  }

  /* ---------- Categorías ---------- */

  categorias(): Categoria[] {
    return this.repositorio.categorias();
  }

  crearCategoria(nombre: string): Categoria {
    return this.repositorio.transaccion(() => {
      this.exigirNombreLibre(nombre);
      return this.exigirCategoria(this.repositorio.crearCategoria(nombre, this.marca()));
    });
  }

  renombrarCategoria(id: number, nombre: string): Categoria {
    return this.repositorio.transaccion(() => {
      this.exigirCategoria(id);
      this.exigirNombreLibre(nombre, id);
      this.repositorio.renombrarCategoria(id, nombre);
      return this.exigirCategoria(id);
    });
  }

  eliminarCategoria(id: number): null {
    return this.repositorio.transaccion(() => {
      this.exigirCategoria(id);
      const usos = this.repositorio.productosDeCategoria(id);
      if (usos > 0) {
        throw new ErrorDominio(
          'CATEGORIA_EN_USO',
          `La usan ${usos} ${usos === 1 ? 'producto' : 'productos'} (contando los dados de baja). Cambiales la categoría antes de eliminarla.`,
        );
      }
      this.repositorio.borrarCategoria(id);
      return null;
    });
  }

  private exigirCategoria(id: number): Categoria {
    const categoria = this.repositorio.categoria(id);
    if (!categoria) throw new ErrorDominio('NO_ENCONTRADO', 'La categoría ya no existe.');
    return categoria;
  }

  private exigirNombreLibre(nombre: string, propia?: number): void {
    const existente = this.repositorio.categoriaPorNombre(nombre);
    if (existente !== undefined && existente !== propia) {
      throw new ErrorDominio('NOMBRE_DUPLICADO', `Ya existe la categoría «${nombre}».`);
    }
  }

  /* ---------- Productos ---------- */

  listar(): Producto[] {
    return this.repositorio.productos();
  }

  /**
   * Alta con stock inicial: el producto nace en cero y, si hay stock inicial,
   * se registra como su primer ingreso. Todo en una transacción.
   */
  crear(entrada: EntradaValidada<'productos:crear'>, rol: Rol): Producto {
    this.exigirCantidades(entrada.unidadVenta, entrada.stockMinimoMilesimas, entrada.stockInicialMilesimas);
    return this.repositorio.transaccion(() => {
      const datos = this.prepararDatos(entrada, entrada.codigo);
      const ahora = this.marca();
      const id = this.repositorio.crearProducto(datos, ahora);
      if (entrada.stockInicialMilesimas > 0) {
        this.repositorio.insertarMovimiento({
          productoId: id,
          tipo: 'INGRESO',
          cantidad: entrada.stockInicialMilesimas,
          stockAnterior: 0,
          motivo: 'Stock inicial',
          referenciaId: null,
          rol,
          ahora,
        });
      }
      return this.exigirProducto(id);
    });
  }

  actualizar(entrada: EntradaValidada<'productos:actualizar'>): Producto {
    return this.repositorio.transaccion(() => {
      const actual = this.exigirProducto(entrada.id);
      if (actual.eliminado) {
        throw new ErrorDominio('PRODUCTO_ELIMINADO', 'El producto está dado de baja. Restauralo para editarlo.');
      }
      if (entrada.unidadVenta !== actual.unidadVenta && this.repositorio.tieneMovimientos(actual.id)) {
        throw new ErrorDominio(
          'UNIDAD_CON_HISTORIAL',
          'No se puede cambiar entre unidad y kilo en un producto con movimientos: cambiaría el sentido de su historial.',
        );
      }
      this.exigirCantidades(entrada.unidadVenta, entrada.stockMinimoMilesimas);
      const datos = this.prepararDatos(entrada, entrada.codigo ?? actual.codigo, actual.id);
      this.repositorio.actualizarProducto(actual.id, { ...datos, activo: entrada.activo }, this.marca());
      return this.exigirProducto(actual.id);
    });
  }

  /** Sin historial se borra; con historial se da de baja y su historial queda intacto. */
  eliminar(id: number): { resultado: 'ELIMINADO' | 'DADO_DE_BAJA' } {
    return this.repositorio.transaccion(() => {
      const producto = this.exigirProducto(id);
      if (this.repositorio.tieneMovimientos(id)) {
        if (!producto.eliminado) this.repositorio.darDeBaja(id, this.marca());
        return { resultado: 'DADO_DE_BAJA' as const };
      }
      this.repositorio.borrarProducto(id);
      return { resultado: 'ELIMINADO' as const };
    });
  }

  restaurar(id: number): Producto {
    return this.repositorio.transaccion(() => {
      const producto = this.exigirProducto(id);
      if (producto.eliminado) this.repositorio.restaurar(id, this.marca());
      return this.exigirProducto(id);
    });
  }

  private exigirProducto(id: number): Producto {
    const producto = this.repositorio.producto(id);
    if (!producto) throw new ErrorDominio('NO_ENCONTRADO', 'El producto ya no existe.');
    return producto;
  }

  private exigirCantidades(unidad: 'UNIDAD' | 'KG', ...cantidades: (number | null)[]): void {
    for (const cantidad of cantidades) {
      if (cantidad !== null && !esCantidadValida(cantidad, unidad)) {
        throw new ErrorDominio('CANTIDAD_INVALIDA', 'Un producto por unidad solo admite cantidades enteras.');
      }
    }
  }

  private prepararDatos(
    entrada: Omit<DatosProducto, 'codigo'>,
    codigo: string | null,
    propio?: number,
  ): DatosProducto {
    if (entrada.categoriaId !== null && !this.repositorio.categoria(entrada.categoriaId)) {
      throw new ErrorDominio('NO_ENCONTRADO', 'La categoría elegida ya no existe.');
    }
    const codigoFinal = codigo ?? this.generarCodigo();
    const existente = this.repositorio.productoPorCodigo(codigoFinal);
    if (existente && existente.id !== propio) {
      throw new ErrorDominio(
        'CODIGO_DUPLICADO',
        existente.eliminado
          ? `El código ${codigoFinal} es de «${existente.nombre}», que está dado de baja. Restauralo o usá otro código.`
          : `El código ${codigoFinal} ya es de «${existente.nombre}».`,
      );
    }
    return {
      codigo: codigoFinal,
      nombre: entrada.nombre,
      descripcion: entrada.descripcion,
      categoriaId: entrada.categoriaId,
      unidadVenta: entrada.unidadVenta,
      precioCentavos: entrada.precioCentavos,
      stockMinimoMilesimas: entrada.stockMinimoMilesimas,
    };
  }

  /** Código interno para productos sin código de barras: P-0001, P-0002… */
  private generarCodigo(): string {
    for (let numero = this.repositorio.cantidadProductos() + 1; ; numero++) {
      const codigo = `P-${String(numero).padStart(4, '0')}`;
      if (!this.repositorio.productoPorCodigo(codigo)) return codigo;
    }
  }
}

/** Texto de cantidad para mensajes de error ("3", "1,25 kg"). */
export function textoCantidad(milesimas: number, unidad: 'UNIDAD' | 'KG'): string {
  return formatearCantidad(milesimas, unidad);
}
