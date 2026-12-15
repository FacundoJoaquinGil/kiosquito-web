/** Los archivos .sql se importan como texto (esbuild loader "text" y plugin de Vitest). */
declare module '*.sql' {
  const contenido: string;
  export default contenido;
}

/** Versión de la aplicación, inyectada al compilar. */
declare const __VERSION_APP__: string;

/** Servidor de licencias y sus claves públicas ("kid:base64,…"), inyectados al compilar. */
declare const __URL_LICENCIAS__: string;
declare const __CLAVES_LICENCIAS__: string;
