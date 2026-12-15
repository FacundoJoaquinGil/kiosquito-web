-- 0007: copias de seguridad cifradas (etapa 8).
--
-- config_respaldos guarda la parte pública del llavero: la clave pública (alcanza para crear
-- copias) y la clave privada envuelta dos veces (con la contraseña de las copias y con la
-- clave de recuperación). Ninguna de las dos credenciales se guarda, ni siquiera como hash.
--
-- respaldos es el historial de copias: no se borran filas; una copia automática reemplazada
-- por otra más nueva queda como ROTADO.

CREATE TABLE config_respaldos (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  llavero TEXT NOT NULL CHECK (json_valid(llavero)),
  carpeta TEXT,
  automatico INTEGER NOT NULL DEFAULT 1 CHECK (automatico IN (0, 1)),
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL
) STRICT;

CREATE TABLE respaldos (
  id INTEGER PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('MANUAL', 'AUTOMATICO', 'PREVIO_RESTAURACION')),
  iniciado_en TEXT NOT NULL,
  terminado_en TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('EN_CURSO', 'OK', 'PENDIENTE', 'ERROR', 'ROTADO')),
  archivo TEXT,
  carpeta TEXT,
  tamano_bytes INTEGER CHECK (tamano_bytes IS NULL OR tamano_bytes >= 0),
  sha256 TEXT,
  error TEXT
) STRICT;

CREATE INDEX respaldos_por_fecha ON respaldos (iniciado_en);

CREATE TRIGGER respaldos_sin_borrar
BEFORE DELETE ON respaldos
BEGIN
  SELECT RAISE(ABORT, 'HISTORIAL_INMUTABLE');
END;

-- Identifica el archivo como base de Kiosquito ("KQST"), para rechazar otra base SQLite al restaurar.
PRAGMA application_id = 1263620948;
