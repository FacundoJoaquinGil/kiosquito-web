import type { ApiKiosquito } from '../shared/contratos';

declare global {
  interface Window {
    /** API expuesta por el preload. Es la única vía de la interfaz hacia los datos. */
    readonly kiosquito: ApiKiosquito;
  }
}

export {};
