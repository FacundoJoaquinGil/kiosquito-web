import path from 'path';
import { describe, expect, it } from 'vitest';

import { POLITICA_CONTENIDO, esOrigenPropio, resolverArchivo, tipoMime } from '../src/main/platform/seguridad';

const RAIZ = path.resolve('/app/dist/renderer');

describe('protocolo app://', () => {
  it('sirve index.html en la raíz', () => {
    expect(resolverArchivo(RAIZ, 'app://kiosquito/')).toBe(path.join(RAIZ, 'index.html'));
    expect(resolverArchivo(RAIZ, 'app://kiosquito/index.html')).toBe(path.join(RAIZ, 'index.html'));
  });

  it('sirve archivos de subcarpetas', () => {
    expect(resolverArchivo(RAIZ, 'app://kiosquito/assets/index-abc.js')).toBe(path.join(RAIZ, 'assets', 'index-abc.js'));
  });

  it('impide salir de la carpeta de la interfaz', () => {
    for (const url of [
      'app://kiosquito/../../main/index.js',
      'app://kiosquito/%2e%2e/%2e%2e/main/index.js',
      'app://kiosquito/..%2f..%2fmain%2findex.js',
      'app://kiosquito/..%5c..%5cmain%5cindex.js',
      'app://kiosquito/a%00.js',
      'app://kiosquito/%E0%A4%A',
    ]) {
      const resultado = resolverArchivo(RAIZ, url);
      expect(resultado === null || resultado.startsWith(RAIZ + path.sep), url).toBe(true);
    }
  });

  it('rechaza otros esquemas y hosts', () => {
    expect(resolverArchivo(RAIZ, 'file:///etc/passwd')).toBeNull();
    expect(resolverArchivo(RAIZ, 'app://otro/index.html')).toBeNull();
    expect(resolverArchivo(RAIZ, 'no es una url')).toBeNull();
  });

  it('asigna tipos MIME conocidos', () => {
    expect(tipoMime('a.js')).toContain('text/javascript');
    expect(tipoMime('a.CSS')).toContain('text/css');
    expect(tipoMime('a.desconocido')).toBe('application/octet-stream');
  });
});

describe('origen propio', () => {
  it('acepta solo app://kiosquito y el servidor de desarrollo si está activo', () => {
    expect(esOrigenPropio('app://kiosquito/index.html')).toBe(true);
    expect(esOrigenPropio('app://kiosquito.evil/index.html')).toBe(false);
    expect(esOrigenPropio('http://localhost:5173/')).toBe(false);
    expect(esOrigenPropio('http://localhost:5173/', 'http://localhost:5173/')).toBe(true);
    expect(esOrigenPropio(undefined)).toBe(false);
  });

  it('no acepta cualquier origen si la URL de desarrollo está vacía o mal formada', () => {
    expect(esOrigenPropio('https://sitio-malicioso.example/', '')).toBe(false);
    expect(esOrigenPropio('http://localhost:51730/', 'http://localhost:5173')).toBe(false);
  });
});

describe('política de contenido', () => {
  it('no permite scripts en línea ni conexiones de red', () => {
    expect(POLITICA_CONTENIDO).toContain("script-src 'self'");
    expect(POLITICA_CONTENIDO).toContain("connect-src 'none'");
    expect(POLITICA_CONTENIDO).not.toContain('unsafe-inline');
    expect(POLITICA_CONTENIDO).not.toContain('unsafe-eval');
  });
});
