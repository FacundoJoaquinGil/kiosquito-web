import fs from 'fs';
import os from 'os';
import path from 'path';

/** Crea una carpeta temporal y devuelve su ruta y una función para borrarla. */
export function carpetaTemporal(prefijo = 'kiosquito-'): { ruta: string; borrar: () => void } {
  const ruta = fs.mkdtempSync(path.join(os.tmpdir(), prefijo));
  return { ruta, borrar: () => fs.rmSync(ruta, { recursive: true, force: true }) };
}

export const ENTORNO_PRUEBA = {
  version: '0.0.0-pruebas',
  variante: 'moderno' as const,
  plataforma: { sistema: 'Prueba', release: '0', arquitectura: 'x64', memoriaTotalMb: 4096 },
  versiones: { electron: '0', chrome: '0', node: process.versions.node },
  inicioProceso: Date.now(),
};
