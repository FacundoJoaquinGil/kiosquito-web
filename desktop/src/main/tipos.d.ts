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

/** Carpeta pública de actualizaciones y claves públicas de su firma ("kid:base64,…"). */
declare const __URL_ACTUALIZACIONES__: string;
declare const __CLAVES_ACTUALIZACIONES__: string;

/** Compilación de medición (etapa 11) y fecha en que se compiló (vencimiento de esa compilación). */
declare const __MEDICION__: boolean;
declare const __FECHA_COMPILACION__: string;
