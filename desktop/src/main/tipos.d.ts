/** Los archivos .sql se importan como texto (esbuild loader "text" y plugin de Vitest). */
declare module '*.sql' {
  const contenido: string;
  export default contenido;
}

/** Versión de la aplicación, inyectada al compilar. */
declare const __VERSION_APP__: string;
