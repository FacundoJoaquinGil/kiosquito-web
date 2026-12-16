/**
 * Tiempos de la interfaz para la compilación de medición (etapa 11). En las demás compilaciones
 * no hace nada: se pregunta una sola vez al proceso principal si la medición está activa.
 */
let activa: Promise<boolean> | null = null;

function medicionActiva(): Promise<boolean> {
  activa ??= window.kiosquito.medicion.estado().then(
    (r) => r.ok && r.datos.activa,
    () => false,
  );
  return activa;
}

export function registrarTiempo(operacion: 'busqueda' | 'carga-venta', ms: number): void {
  void medicionActiva().then((si) => {
    if (si) void window.kiosquito.medicion.registrar({ operacion, ms: Math.round(ms * 10) / 10 });
  });
}
