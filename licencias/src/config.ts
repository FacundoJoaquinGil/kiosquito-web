/** Configuración por variables de entorno. Falta algo obligatorio: el servidor no arranca. */
export interface Configuracion {
  puerto: number;
  baseDeDatos: string;
  clavePrivada: string;
  secretoPanel: Buffer;
  tokenEmision: string | null;
  confiarEnProxy: boolean;
  /** Carpeta con los instaladores y manifiestos firmados que se sirven en /actualizaciones (opcional). */
  carpetaActualizaciones: string | null;
}

export function leerConfiguracion(entorno: NodeJS.ProcessEnv = process.env): Configuracion {
  const faltan = ['DATABASE_URL', 'CLAVE_PRIVADA', 'SECRETO_PANEL'].filter((v) => !entorno[v]);
  if (faltan.length > 0) throw new Error(`Faltan variables de entorno: ${faltan.join(', ')} (ver .env.example)`);
  const secretoPanel = Buffer.from(entorno.SECRETO_PANEL!, 'base64url');
  if (secretoPanel.length < 32) throw new Error('SECRETO_PANEL tiene que tener al menos 32 bytes (npm run claves)');
  const puerto = Number(entorno.PORT ?? 3100);
  if (!Number.isInteger(puerto) || puerto <= 0 || puerto > 65535) throw new Error('PORT no es un puerto válido');
  const token = entorno.TOKEN_EMISION?.trim() ?? '';
  if (token !== '' && token.length < 32) throw new Error('TOKEN_EMISION tiene que tener al menos 32 caracteres');
  return {
    puerto,
    baseDeDatos: entorno.DATABASE_URL!,
    clavePrivada: entorno.CLAVE_PRIVADA!,
    secretoPanel,
    tokenEmision: token === '' ? null : token,
    confiarEnProxy: entorno.TRUST_PROXY === '1',
    carpetaActualizaciones: entorno.CARPETA_ACTUALIZACIONES?.trim() || null,
  };
}
