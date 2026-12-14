/**
 * Windows no distingue mayúsculas en los nombres de archivo: dos archivos que solo
 * difieren en eso ("Paginacion.tsx" y "paginacion.ts") se pisan al descargar el código
 * y la compilación falla. Esta prueba lo detecta en Linux, antes de llegar a Windows.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const RAIZ = path.resolve(__dirname, '..');
const IGNORAR = new Set(['node_modules', 'dist', 'release', '.stage', '.tmp']);

function listar(carpeta: string): string[] {
  return fs.readdirSync(carpeta, { withFileTypes: true }).flatMap((entrada) => {
    if (IGNORAR.has(entrada.name)) return [];
    const ruta = path.join(carpeta, entrada.name);
    return entrada.isDirectory() ? [ruta, ...listar(ruta)] : [ruta];
  });
}

describe('nombres de archivos', () => {
  it('no hay dos rutas que solo difieran en mayúsculas', () => {
    const vistas = new Map<string, string>();
    const choques: string[] = [];
    for (const ruta of listar(RAIZ)) {
      const relativa = path.relative(RAIZ, ruta);
      const clave = relativa.toLowerCase();
      const anterior = vistas.get(clave);
      if (anterior) choques.push(`${anterior} ↔ ${relativa}`);
      vistas.set(clave, relativa);
    }
    expect(choques).toEqual([]);
  });
});
