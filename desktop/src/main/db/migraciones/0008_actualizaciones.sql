-- 0008: copia automática antes de instalar una actualización (etapa 10).
-- SQLite no permite cambiar un CHECK: se rearma la tabla respaldos con el tipo nuevo, conservando
-- todas sus filas y la regla de que el historial no se borra.

CREATE TABLE respaldos_nueva (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('MANUAL', 'AUTOMATICO', 'PREVIO_RESTAURACION', 'PREVIO_ACTUALIZACION')),
  iniciado_en TEXT NOT NULL,
  terminado_en TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('EN_CURSO', 'OK', 'PENDIENTE', 'ERROR', 'ROTADO')),
  archivo TEXT,
  carpeta TEXT,
  tamano_bytes INTEGER CHECK (tamano_bytes IS NULL OR tamano_bytes >= 0),
  sha256 TEXT,
  error TEXT
) STRICT;

INSERT INTO respaldos_nueva (id, tipo, iniciado_en, terminado_en, estado, archivo, carpeta, tamano_bytes, sha256, error)
SELECT id, tipo, iniciado_en, terminado_en, estado, archivo, carpeta, tamano_bytes, sha256, error FROM respaldos;

DROP TRIGGER respaldos_sin_borrar;
DROP TABLE respaldos;
ALTER TABLE respaldos_nueva RENAME TO respaldos;

CREATE INDEX respaldos_por_fecha ON respaldos (iniciado_en);

CREATE TRIGGER respaldos_sin_borrar
BEFORE DELETE ON respaldos
BEGIN
  SELECT RAISE(ABORT, 'HISTORIAL_INMUTABLE');
END;
