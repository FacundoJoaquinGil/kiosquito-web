-- Etapa 4: caja (solo efectivo físico).
--
-- Una sesión de caja va de la apertura al cierre y puede durar varios días. Cada
-- movimiento pertenece a exactamente una sesión, así que el efectivo esperado es
-- siempre: monto inicial + suma de los movimientos de esa sesión. Tarjeta y
-- transferencia no pasan por acá: se informan desde las ventas.
--
-- La base garantiza:
--   * Hay como máximo una sesión abierta.
--   * Solo se registran movimientos en la sesión abierta.
--   * Los movimientos no se modifican ni se borran; una sesión cerrada tampoco.
--   * Al cerrar, el esperado guardado coincide con monto inicial + movimientos,
--     y la diferencia es contado − esperado.

CREATE TABLE sesiones_caja (
  id                     INTEGER PRIMARY KEY,
  estado                 TEXT    NOT NULL CHECK (estado IN ('ABIERTA', 'CERRADA')),
  abierta_en             TEXT    NOT NULL,
  abierta_por            TEXT    NOT NULL CHECK (abierta_por IN ('OWNER', 'EMPLOYEE')),
  monto_inicial_centavos INTEGER NOT NULL CHECK (monto_inicial_centavos >= 0),
  nota_apertura          TEXT             CHECK (nota_apertura IS NULL OR length(nota_apertura) <= 150),
  cerrada_en             TEXT,
  cerrada_por            TEXT             CHECK (cerrada_por IS NULL OR cerrada_por IN ('OWNER', 'EMPLOYEE')),
  contado_centavos       INTEGER          CHECK (contado_centavos IS NULL OR contado_centavos >= 0),
  esperado_centavos      INTEGER,
  diferencia_centavos    INTEGER,
  nota_cierre            TEXT             CHECK (nota_cierre IS NULL OR length(nota_cierre) <= 150),
  -- Totales congelados al cerrar (JSON), para el historial de cierres.
  resumen                TEXT,
  CHECK (
    (estado = 'ABIERTA' AND cerrada_en IS NULL AND cerrada_por IS NULL AND contado_centavos IS NULL
      AND esperado_centavos IS NULL AND diferencia_centavos IS NULL AND resumen IS NULL)
    OR
    (estado = 'CERRADA' AND cerrada_en IS NOT NULL AND cerrada_por IS NOT NULL AND contado_centavos IS NOT NULL
      AND esperado_centavos IS NOT NULL AND resumen IS NOT NULL
      AND diferencia_centavos = contado_centavos - esperado_centavos)
  )
) STRICT;

CREATE UNIQUE INDEX sesiones_caja_una_abierta ON sesiones_caja (estado) WHERE estado = 'ABIERTA';
CREATE INDEX sesiones_caja_cierre ON sesiones_caja (cerrada_en);

CREATE TABLE movimientos_caja (
  id                INTEGER PRIMARY KEY,
  sesion_id         INTEGER NOT NULL REFERENCES sesiones_caja (id) ON DELETE RESTRICT,
  tipo              TEXT    NOT NULL CHECK (tipo IN ('VENTA_EFECTIVO', 'INGRESO', 'EGRESO', 'DEVOLUCION_EFECTIVO', 'CANCELACION_EFECTIVO')),
  -- Con signo: entra positivo, sale negativo.
  importe_centavos  INTEGER NOT NULL CHECK (importe_centavos <> 0),
  descripcion       TEXT             CHECK (descripcion IS NULL OR length(descripcion) <= 150),
  -- Venta o devolución que lo originó (desde las etapas 5 y 6).
  referencia_id     INTEGER,
  rol               TEXT    NOT NULL CHECK (rol IN ('OWNER', 'EMPLOYEE')),
  creado_en         TEXT    NOT NULL,
  CHECK (tipo NOT IN ('VENTA_EFECTIVO', 'INGRESO') OR importe_centavos > 0),
  CHECK (tipo NOT IN ('EGRESO', 'DEVOLUCION_EFECTIVO', 'CANCELACION_EFECTIVO') OR importe_centavos < 0),
  CHECK (tipo NOT IN ('INGRESO', 'EGRESO') OR descripcion IS NOT NULL)
) STRICT;

CREATE INDEX movimientos_caja_sesion ON movimientos_caja (sesion_id, id);
CREATE INDEX movimientos_caja_fecha ON movimientos_caja (creado_en);

CREATE TRIGGER movimientos_caja_solo_sesion_abierta
BEFORE INSERT ON movimientos_caja
WHEN (SELECT estado FROM sesiones_caja WHERE id = NEW.sesion_id) IS NOT 'ABIERTA'
BEGIN
  SELECT RAISE(ABORT, 'CAJA_CERRADA');
END;

CREATE TRIGGER movimientos_caja_sin_cambios
BEFORE UPDATE ON movimientos_caja
BEGIN
  SELECT RAISE(ABORT, 'CAJA_INMUTABLE');
END;

CREATE TRIGGER movimientos_caja_sin_borrado
BEFORE DELETE ON movimientos_caja
BEGIN
  SELECT RAISE(ABORT, 'CAJA_INMUTABLE');
END;

CREATE TRIGGER sesiones_caja_sin_borrado
BEFORE DELETE ON sesiones_caja
BEGIN
  SELECT RAISE(ABORT, 'CAJA_INMUTABLE');
END;

-- Cerrada no cambia; abierta solo puede pasar a cerrada, sin tocar los datos de apertura.
CREATE TRIGGER sesiones_caja_cerrada_inmutable
BEFORE UPDATE ON sesiones_caja
WHEN OLD.estado = 'CERRADA'
  OR NEW.id IS NOT OLD.id
  OR NEW.abierta_en IS NOT OLD.abierta_en
  OR NEW.abierta_por IS NOT OLD.abierta_por
  OR NEW.monto_inicial_centavos IS NOT OLD.monto_inicial_centavos
  OR NEW.nota_apertura IS NOT OLD.nota_apertura
  OR NEW.estado IS NOT 'CERRADA'
BEGIN
  SELECT RAISE(ABORT, 'CAJA_INMUTABLE');
END;

CREATE TRIGGER sesiones_caja_esperado_correcto
BEFORE UPDATE ON sesiones_caja
WHEN OLD.estado = 'ABIERTA' AND NEW.estado = 'CERRADA'
  AND NEW.esperado_centavos IS NOT OLD.monto_inicial_centavos
  + COALESCE((SELECT sum(importe_centavos) FROM movimientos_caja WHERE sesion_id = OLD.id), 0)
BEGIN
  SELECT RAISE(ABORT, 'ESPERADO_INCORRECTO');
END;
