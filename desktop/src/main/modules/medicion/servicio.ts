/**
 * Medición (etapa 11). Solo en la compilación de medición (KIOSQUITO_MEDICION=1); en las demás,
 * los canales responden que no está disponible.
 *
 * - Toma el tiempo de cada pedido al proceso principal y la memoria de todos los procesos, y cada
 *   5 minutos los anota en registros/medicion-*.csv, para mandar después del uso en la PC lenta.
 * - Herramientas para la PC de prueba: cargar miles de productos de ejemplo y simular una jornada
 *   de ventas con los servicios reales (cada venta en su propia transacción, como en el mostrador).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

import type { Canal } from '../../../shared/canales';
import { ErrorDominio } from '../../../shared/errores';
import type { EstadoMedicion, MemoriaMedida, TiempoMedido } from '../../../shared/modelos';
import type { Base } from '../../db/conexion';
import type { Manejadores } from '../../ipc/procesador';
import { repararCola } from '../../platform/archivos-texto';

const MIB = 1024 * 1024;
const CADA_MS = 5 * 60_000;
const MUESTRAS = 2000;

export interface OpcionesMedicion {
  activa: boolean;
  /** Hasta cuándo funciona la compilación de medición (fecha de compilación + 30 días). */
  venceEn: string | null;
  carpeta: string;
  memoria: () => MemoriaMedida;
  abrirCarpeta: (carpeta: string) => void;
  ahora?: () => Date;
}

class Acumulado {
  cantidad = 0;
  total = 0;
  maximo = 0;
  muestras: number[] = [];

  agregar(ms: number): void {
    this.cantidad++;
    this.total += ms;
    this.maximo = Math.max(this.maximo, ms);
    if (this.muestras.length < MUESTRAS) this.muestras.push(ms);
    else this.muestras[Math.floor(Math.random() * MUESTRAS)] = ms;
  }

  resumen(nombre: string): TiempoMedido {
    const ordenadas = [...this.muestras].sort((a, b) => a - b);
    const p95 = ordenadas[Math.min(ordenadas.length - 1, Math.floor(ordenadas.length * 0.95))] ?? 0;
    return {
      nombre,
      cantidad: this.cantidad,
      promedioMs: this.cantidad === 0 ? 0 : Math.round((this.total / this.cantidad) * 10) / 10,
      p95Ms: Math.round(p95 * 10) / 10,
      maximoMs: Math.round(this.maximo * 10) / 10,
    };
  }
}

const MARCAS = ['La Serenísima', 'Arcor', 'Coca-Cola', 'Terrabusi', 'Bagley', 'Molinos', 'Ledesma', 'Milkaut', 'Paladini', 'Quilmes', 'Pepsico', 'Knorr', 'Manaos', 'Fargo', 'Bimbo'];
const TIPOS = ['Leche', 'Yogur', 'Galletitas', 'Gaseosa', 'Alfajor', 'Caramelos', 'Fideos', 'Arroz', 'Azúcar', 'Yerba', 'Jabón', 'Queso', 'Salame', 'Pan lactal', 'Agua', 'Jugo', 'Chocolate', 'Papas fritas'];
const TAMANOS = ['250 g', '500 g', '1 kg', '500 ml', '1 l', '1,5 l', '2,25 l', 'x 6', 'x 12', 'mini', 'familiar'];

export class ServicioMedicion {
  private readonly tiempos = new Map<string, Acumulado>();
  /** Archivos cuya cola ya se revisó en esta sesión (ver repararCola). */
  private readonly revisados = new Set<string>();
  private ventana = new Map<string, Acumulado>();
  private readonly ahora: () => Date;
  private readonly inicio: number;
  private ultimaCarga: EstadoMedicion['ultimaCarga'] = null;
  private ultimaJornada: EstadoMedicion['ultimaJornada'] = null;
  private arranqueMs: number | null = null;

  constructor(
    private readonly db: Base,
    private readonly opciones: OpcionesMedicion,
  ) {
    this.ahora = opciones.ahora ?? (() => new Date());
    this.inicio = this.ahora().getTime();
  }

  get activa(): boolean {
    return this.opciones.activa;
  }

  private exigirActiva(): void {
    if (!this.opciones.activa) throw new ErrorDominio('NO_DISPONIBLE', 'Esta herramienta solo existe en la compilación de medición.');
  }

  /* ---------------------------------------------------------------- */
  /* Tiempos y memoria                                                 */
  /* ---------------------------------------------------------------- */

  anotar(nombre: string, ms: number): void {
    if (!this.opciones.activa) return;
    for (const mapa of [this.tiempos, this.ventana]) {
      let acumulado = mapa.get(nombre);
      if (!acumulado) mapa.set(nombre, (acumulado = new Acumulado()));
      acumulado.agregar(ms);
    }
  }

  /** Envuelve los manejadores para tomar el tiempo de cada pedido (incluye la base de datos). */
  envolver(manejadores: Manejadores): Manejadores {
    if (!this.opciones.activa) return manejadores;
    const envueltos: Record<string, unknown> = {};
    for (const [canal, manejador] of Object.entries(manejadores) as Array<[Canal, (e: unknown, c: unknown) => unknown]>) {
      if (canal.startsWith('medicion:')) {
        envueltos[canal] = manejador;
        continue;
      }
      envueltos[canal] = async (entrada: unknown, contexto: unknown) => {
        const desde = performance.now();
        try {
          return await manejador(entrada, contexto);
        } finally {
          this.anotar(canal, performance.now() - desde);
        }
      };
    }
    return envueltos as Manejadores;
  }

  private escribir(archivo: string, encabezado: string, lineas: string[]): void {
    if (lineas.length === 0) return;
    try {
      fs.mkdirSync(this.opciones.carpeta, { recursive: true });
      const ruta = path.join(this.opciones.carpeta, archivo);
      if (!fs.existsSync(ruta)) fs.writeFileSync(ruta, `${encabezado}\n`);
      else if (!this.revisados.has(archivo)) repararCola(ruta);
      this.revisados.add(archivo);
      fs.appendFileSync(ruta, `${lineas.join('\n')}\n`);
    } catch {
      // Sin lugar en el disco (o sin permiso) se pierde esta anotación; la app sigue igual.
    }
  }

  registrarInicio(arranqueMs: number, datos: { version: string; variante: string; cierreAnteriorLimpio: boolean }): void {
    if (!this.opciones.activa) return;
    this.arranqueMs = arranqueMs;
    const m = this.opciones.memoria();
    this.escribir('medicion-inicio.csv', 'fecha,version,variante,arranque_ms,memoria_total_mb,memoria_libre_sistema_mb,cierre_anterior_limpio', [
      [this.ahora().toISOString(), datos.version, datos.variante, arranqueMs, m.totalMb, m.libreSistemaMb, datos.cierreAnteriorLimpio ? 'si' : 'no'].join(','),
    ]);
  }

  /** Cada 5 minutos: memoria y tiempos del intervalo. */
  volcar(): void {
    if (!this.opciones.activa) return;
    const fecha = this.ahora().toISOString();
    const minutos = Math.round((this.ahora().getTime() - this.inicio) / 60_000);
    const m = this.opciones.memoria();
    this.escribir(
      'medicion-memoria.csv',
      'fecha,minutos_abierta,total_mb,principal_mb,ventana_mb,gpu_mb,otros_mb,libre_sistema_mb,base_mb',
      [[fecha, minutos, m.totalMb, m.principalMb, m.ventanaMb, m.gpuMb, m.otrosMb, m.libreSistemaMb, this.tamanoBaseMb()].join(',')],
    );
    const lineas = [...this.ventana.entries()].map(([nombre, a]) => {
      const r = a.resumen(nombre);
      return [fecha, minutos, nombre, r.cantidad, r.promedioMs, r.p95Ms, r.maximoMs].join(',');
    });
    this.escribir('medicion-tiempos.csv', 'fecha,minutos_abierta,operacion,cantidad,promedio_ms,p95_ms,maximo_ms', lineas);
    this.ventana = new Map();
  }

  iniciarVolcado(): NodeJS.Timeout | null {
    if (!this.opciones.activa) return null;
    const reloj = setInterval(() => this.volcar(), CADA_MS);
    reloj.unref();
    return reloj;
  }

  private tamanoBaseMb(): number {
    try {
      return Math.round((fs.statSync(this.db.name).size / MIB) * 10) / 10;
    } catch {
      return 0;
    }
  }

  estado(): EstadoMedicion {
    return {
      activa: this.opciones.activa,
      venceEn: this.opciones.venceEn,
      carpeta: this.opciones.carpeta,
      arranqueMs: this.arranqueMs,
      minutosAbierta: Math.round((this.ahora().getTime() - this.inicio) / 60_000),
      memoria: this.opciones.activa ? this.opciones.memoria() : null,
      baseMb: this.tamanoBaseMb(),
      tiempos: [...this.tiempos.entries()]
        .map(([nombre, a]) => a.resumen(nombre))
        .sort((a, b) => b.cantidad - a.cantidad)
        .slice(0, 15),
      ultimaCarga: this.ultimaCarga,
      ultimaJornada: this.ultimaJornada,
    };
  }

  abrirCarpeta(): null {
    this.exigirActiva();
    fs.mkdirSync(this.opciones.carpeta, { recursive: true });
    this.opciones.abrirCarpeta(this.opciones.carpeta);
    return null;
  }

  /* ---------------------------------------------------------------- */
  /* Herramientas para la PC de prueba                                 */
  /* ---------------------------------------------------------------- */

  /** Carga productos de ejemplo con nombres realistas, en una sola transacción. */
  cargarProductos(cantidad: number, manejadores: Manejadores): EstadoMedicion {
    this.exigirActiva();
    const desde = performance.now();
    const base = Number(this.db.prepare<[], { n: number }>('SELECT count(*) AS n FROM productos').get()?.n ?? 0);
    this.db.transaction(() => {
      for (let i = 0; i < cantidad; i++) {
        const n = base + i;
        const kg = n % 12 === 0;
        void manejadores['productos:crear'](
          {
            nombre: `${TIPOS[n % TIPOS.length]} ${MARCAS[Math.floor(n / TIPOS.length) % MARCAS.length]} ${TAMANOS[n % TAMANOS.length]} ${n}`,
            codigo: `779${String(1_000_000_000 + n).slice(-10)}`,
            descripcion: '',
            categoriaId: null,
            unidadVenta: kg ? 'KG' : 'UNIDAD',
            precioCentavos: 30_000 + ((n * 7919) % 900_000),
            stockMinimoMilesimas: null,
            stockInicialMilesimas: 1_000_000_000,
          },
          { rol: 'OWNER' },
        );
      }
    })();
    this.ultimaCarga = { cantidad, ms: Math.round(performance.now() - desde) };
    return this.estado();
  }

  /**
   * Simula una jornada: abre la caja si hace falta y registra ventas de 1 a 4 productos, cada una
   * por el mismo camino que una venta del mostrador. Mide cada venta.
   */
  async simularJornada(ventas: number, manejadores: Manejadores): Promise<EstadoMedicion> {
    this.exigirActiva();
    const contexto = { rol: 'OWNER' as const };
    const productos = this.db
      .prepare<[], { id: number; precio: number; kg: number }>(
        "SELECT id, precio_centavos AS precio, unidad = 'KG' AS kg FROM productos WHERE activo = 1 AND eliminado_en IS NULL AND stock >= 100000 LIMIT 5000",
      )
      .all();
    if (productos.length === 0) throw new ErrorDominio('ENTRADA_INVALIDA', 'Primero cargá productos de prueba.');
    const caja = (await manejadores['caja:estado'](undefined, contexto)) as { sesion: unknown };
    if (!caja.sesion) await manejadores['caja:abrir']({ montoInicialCentavos: 0, nota: 'Medición' }, contexto);

    const medicion = new Acumulado();
    const desde = performance.now();
    const marca = Date.now().toString(36);
    for (let v = 0; v < ventas; v++) {
      const items: Array<{ productoId: number; cantidadMilesimas: number }> = [];
      let total = 0;
      const usados = new Set<number>();
      for (let k = 0; k < 1 + (v % 4); k++) {
        const p = productos[(v * 31 + k * 17) % productos.length]!;
        if (usados.has(p.id)) continue;
        usados.add(p.id);
        const cantidad = p.kg ? 250 : 1000;
        items.push({ productoId: p.id, cantidadMilesimas: cantidad });
        total += Math.round((p.precio * cantidad) / 1000);
      }
      const inicio = performance.now();
      await manejadores['ventas:registrar'](
        {
          claveIdempotencia: `medicion-${marca}-${v}`,
          items,
          metodoPago: v % 3 === 0 ? 'TARJETA' : 'EFECTIVO',
          pagaConCentavos: null,
          totalEsperadoCentavos: total,
        },
        contexto,
      );
      const ms = performance.now() - inicio;
      medicion.agregar(ms);
      this.anotar('jornada:venta', ms);
      // Cede el turno para que la interfaz siga respondiendo durante la simulación.
      await new Promise((r) => setImmediate(r));
    }
    const r = medicion.resumen('venta');
    this.ultimaJornada = { ventas, ms: Math.round(performance.now() - desde), promedioMs: r.promedioMs, p95Ms: r.p95Ms, maximoMs: r.maximoMs };
    return this.estado();
  }
}

/** Memoria de todos los procesos de Electron (lo que muestra el Administrador de tareas). */
export function memoriaDeProcesos(metricas: Array<{ type: string; memory: { workingSetSize: number } }>): MemoriaMedida {
  let principal = 0;
  let ventana = 0;
  let gpu = 0;
  let otros = 0;
  for (const proceso of metricas) {
    const kb = proceso.memory.workingSetSize;
    if (proceso.type === 'Browser') principal += kb;
    else if (proceso.type === 'Tab') ventana += kb;
    else if (proceso.type === 'GPU') gpu += kb;
    else otros += kb;
  }
  const mb = (kb: number) => Math.round(kb / 1024);
  return {
    totalMb: mb(principal + ventana + gpu + otros),
    principalMb: mb(principal),
    ventanaMb: mb(ventana),
    gpuMb: mb(gpu),
    otrosMb: mb(otros),
    libreSistemaMb: Math.round(os.freemem() / MIB),
  };
}
