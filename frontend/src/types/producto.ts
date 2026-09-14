export type UnidadMedida =
  | "Unidad"
  | "Kg"
  | "Gr"
  | "Litro"
  | "Ml"
  | "Pack"
  | "Caja";

export type EstadoStock =
  | "normal"
  | "bajo"
  | "sin-stock";

export interface Producto {
  id: number;
  codigo: string;
  nombre: string;
  descripcion?: string;

  marca: string;
  rubro: string;

  unidadMedida: UnidadMedida;

  stockActual: number;
  stockMinimo: number;
  stockMaximo: number;

  precioCompra: number;
  precioVenta: number;

  iva: number;

  proveedores: string[];
  etiquetas: string[];

  fechaVencimiento?: string;

  activo: boolean;
}