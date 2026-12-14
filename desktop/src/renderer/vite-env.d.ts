/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" solo en `npm run build:demo` (archivo .env.demo). */
  readonly VITE_DATOS_DEMO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
