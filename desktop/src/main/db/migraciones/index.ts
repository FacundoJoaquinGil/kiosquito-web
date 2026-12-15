/**
 * Lista ordenada de migraciones. El SQL se incrusta en el ejecutable al compilar,
 * así no se leen archivos sueltos del disco al iniciar.
 *
 * Para agregar una migración: crear NNNN_descripcion.sql y sumarla al final de esta lista.
 * Una migración publicada nunca se modifica.
 */
import type { Migracion } from '../migrador';
import inicial from './0001_inicial.sql';
import comercioUsuarios from './0002_comercio_usuarios.sql';
import productosStock from './0003_productos_stock.sql';
import caja from './0004_caja.sql';
import ventas from './0005_ventas.sql';
import devoluciones from './0006_devoluciones.sql';
import respaldos from './0007_respaldos.sql';
import actualizaciones from './0008_actualizaciones.sql';

export const MIGRACIONES: readonly Migracion[] = [
  { version: 1, nombre: '0001_inicial', sql: inicial },
  { version: 2, nombre: '0002_comercio_usuarios', sql: comercioUsuarios },
  { version: 3, nombre: '0003_productos_stock', sql: productosStock },
  { version: 4, nombre: '0004_caja', sql: caja },
  { version: 5, nombre: '0005_ventas', sql: ventas },
  { version: 6, nombre: '0006_devoluciones', sql: devoluciones },
  { version: 7, nombre: '0007_respaldos', sql: respaldos },
  { version: 8, nombre: '0008_actualizaciones', sql: actualizaciones },
];
