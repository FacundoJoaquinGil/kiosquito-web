/**
 * Límite de pedidos por clave (IP, o IP + usuario) en una ventana de tiempo. En memoria: si el
 * servidor se reinicia, la cuenta empieza de nuevo, lo que alcanza para frenar la prueba masiva.
 */
export class LimitePedidos {
  private readonly registros = new Map<string, number[]>();

  constructor(
    private readonly maximo: number,
    private readonly ventanaMs: number,
    private readonly ahora: () => number = Date.now,
  ) {}

  /** Registra el pedido y devuelve true si todavía está dentro del límite. */
  permitir(clave: string): boolean {
    const desde = this.ahora() - this.ventanaMs;
    const recientes = (this.registros.get(clave) ?? []).filter((t) => t > desde);
    if (recientes.length >= this.maximo) {
      this.registros.set(clave, recientes);
      return false;
    }
    recientes.push(this.ahora());
    this.registros.set(clave, recientes);
    if (this.registros.size > 10_000) this.limpiar(desde);
    return true;
  }

  private limpiar(desde: number): void {
    for (const [clave, tiempos] of this.registros) {
      if (tiempos.every((t) => t <= desde)) this.registros.delete(clave);
    }
  }
}
