-- 0001: datos internos de la aplicación.
-- Las tablas comerciales (productos, ventas, caja...) se agregan en sus propias
-- migraciones, una por etapa del plan, para que cada cambio de esquema sea revisable.
--
-- Piso de compatibilidad: SQLite 3.45 (better-sqlite3 9.6 en Electron 22).

CREATE TABLE app_meta (
  clave TEXT PRIMARY KEY NOT NULL,
  valor TEXT NOT NULL
) STRICT;
