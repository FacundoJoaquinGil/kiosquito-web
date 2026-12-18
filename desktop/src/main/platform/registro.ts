/**
 * Registro de eventos en archivo, pensado para discos mecánicos:
 * acumula líneas en memoria y escribe en lote cada pocos segundos,
 * en lugar de tocar el disco por cada evento. Los errores se escriben al instante.
 */
import fs from 'fs';
import path from 'path';

import { repararCola } from './archivos-texto';

type Nivel = 'INFO' | 'AVISO' | 'ERROR';

const TAMANO_MAXIMO_BYTES = 1024 * 1024;
const INTERVALO_ESCRITURA_MS = 3000;
/** Fin de línea de Windows: el Bloc de notas de Windows 7 muestra todo en una sola línea con "\n" solo. */
const FIN_DE_LINEA = process.platform === 'win32' ? '\r\n' : '\n';

export class Registro {
  private pendientes: string[] = [];
  private temporizador: NodeJS.Timeout | undefined;

  constructor(private readonly archivo: string) {
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    repararCola(archivo);
    this.temporizador = setInterval(() => this.volcar(), INTERVALO_ESCRITURA_MS);
    this.temporizador.unref();
  }

  info(mensaje: string, datos?: unknown): void {
    this.agregar('INFO', mensaje, datos);
  }

  aviso(mensaje: string, datos?: unknown): void {
    this.agregar('AVISO', mensaje, datos);
  }

  error(mensaje: string, datos?: unknown): void {
    this.agregar('ERROR', mensaje, datos);
    this.volcar();
  }

  /** Escribe lo pendiente de forma sincrónica. Se llama al cerrar la aplicación. */
  cerrar(): void {
    if (this.temporizador) clearInterval(this.temporizador);
    this.temporizador = undefined;
    this.volcar();
  }

  private agregar(nivel: Nivel, mensaje: string, datos?: unknown): void {
    const detalle = datos === undefined ? '' : ` ${describir(datos)}`;
    this.pendientes.push(`${new Date().toISOString()} ${nivel} ${mensaje}${detalle}${FIN_DE_LINEA}`);
  }

  private volcar(): void {
    if (this.pendientes.length === 0) return;
    const texto = this.pendientes.join('');
    this.pendientes = [];
    try {
      this.rotarSiHaceFalta();
      fs.appendFileSync(this.archivo, texto, 'utf8');
    } catch {
      // Si no se puede escribir el registro (disco lleno, permisos), la aplicación sigue:
      // el registro nunca debe impedir una venta.
    }
  }

  private rotarSiHaceFalta(): void {
    try {
      if (fs.statSync(this.archivo).size < TAMANO_MAXIMO_BYTES) return;
      fs.renameSync(this.archivo, `${this.archivo}.1`);
    } catch {
      // El archivo todavía no existe.
    }
  }
}

function describir(datos: unknown): string {
  if (datos instanceof Error) return `${datos.name}: ${datos.message}\n${datos.stack ?? ''}`;
  try {
    return JSON.stringify(datos);
  } catch {
    return String(datos);
  }
}
