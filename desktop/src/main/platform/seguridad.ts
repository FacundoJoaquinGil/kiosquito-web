/**
 * Reglas de seguridad puras (sin Electron), compartidas por el proceso principal,
 * la configuración de Vite y las pruebas.
 */
import path from 'path';

export const ESQUEMA = 'app';
export const HOST = 'kiosquito';
export const ORIGEN_APP = `${ESQUEMA}://${HOST}`;
export const URL_INICIO = `${ORIGEN_APP}/index.html`;

/**
 * Política de contenido de la interfaz empaquetada: solo recursos propios,
 * sin scripts en línea, sin conexiones de red y sin incrustar la app en otro sitio.
 */
export const POLITICA_CONTENIDO = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
};

export function tipoMime(ruta: string): string {
  return TIPOS[path.extname(ruta).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Traduce una URL app://kiosquito/... a un archivo dentro de `raiz`.
 * Devuelve null si la URL no es del origen propio o intenta salir de la carpeta.
 */
export function resolverArchivo(raiz: string, url: string): string | null {
  let destino: URL;
  try {
    destino = new URL(url);
  } catch {
    return null;
  }
  if (destino.protocol !== `${ESQUEMA}:` || destino.host !== HOST) return null;

  let relativo: string;
  try {
    relativo = decodeURIComponent(destino.pathname);
  } catch {
    return null;
  }
  if (relativo.includes('\0')) return null;
  if (relativo === '/' || relativo === '') relativo = '/index.html';

  const raizAbsoluta = path.resolve(raiz);
  const archivo = path.resolve(raizAbsoluta, `.${relativo}`);
  const dentro = archivo === raizAbsoluta || archivo.startsWith(raizAbsoluta + path.sep);
  return dentro ? archivo : null;
}

/** ¿La URL pertenece a la interfaz propia (o al servidor de desarrollo, si está activo)? */
export function esOrigenPropio(url: string | undefined, urlDesarrollo?: string): boolean {
  if (!url) return false;
  if (url.startsWith(`${ORIGEN_APP}/`)) return true;
  // Una URL de desarrollo vacía o sin barra final aceptaría orígenes ajenos ("" es prefijo de todo).
  return urlDesarrollo !== undefined && urlDesarrollo.endsWith('/') && url.startsWith(urlDesarrollo);
}
