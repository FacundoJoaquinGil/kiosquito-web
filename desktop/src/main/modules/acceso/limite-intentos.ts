/**
 * Freno a la prueba de contraseñas: tras 5 intentos fallidos seguidos, cada nuevo
 * intento obliga a esperar (30 s, 60 s, 120 s… hasta 15 min). Un acierto reinicia
 * la cuenta. Se lleva en memoria: lo que protege es el mostrador, no el disco
 * (quien tiene el disco ya tiene la base; para eso están los respaldos cifrados).
 */
const LIBRES = 5;
const ESPERA_BASE_MS = 30_000;
const ESPERA_MAXIMA_MS = 15 * 60_000;

interface Estado {
  fallos: number;
  bloqueadoHasta: number;
}

export class LimiteIntentos {
  private readonly estados = new Map<string, Estado>();

  constructor(private readonly ahora: () => number = Date.now) {}

  /** Milisegundos que faltan para poder intentar; 0 si puede intentar ya. */
  espera(clave: string): number {
    const estado = this.estados.get(clave);
    return estado ? Math.max(0, estado.bloqueadoHasta - this.ahora()) : 0;
  }

  registrarFallo(clave: string): void {
    const estado = this.estados.get(clave) ?? { fallos: 0, bloqueadoHasta: 0 };
    estado.fallos += 1;
    if (estado.fallos >= LIBRES) {
      const espera = Math.min(ESPERA_BASE_MS * 2 ** (estado.fallos - LIBRES), ESPERA_MAXIMA_MS);
      estado.bloqueadoHasta = this.ahora() + espera;
    }
    this.estados.set(clave, estado);
  }

  registrarAcierto(clave: string): void {
    this.estados.delete(clave);
  }
}
