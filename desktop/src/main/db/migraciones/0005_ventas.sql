-- Etapa 5: ventas.
--
-- Una venta y todos sus efectos (ítems con precio congelado, movimientos de stock y,
-- si es en efectivo, el movimiento de caja) se guardan en una sola transacción.
-- La clave de idempotencia evita que un doble clic o un reintento la registre dos veces.
--
-- La base garantiza:
--   * Número de venta y clave de idempotencia únicos.
--   * Ventas e ítems no se borran; de un ítem solo puede crecer la cantidad devuelta
--     (etapa 6) y de una venta solo puede cambiar el estado.
--   * Un movimiento de stock de tipo VENTA siempre apunta a su venta.

CREATE TABLE ventas (
  id                 INTEGER PRIMARY KEY,
  numero             INTEGER NOT NULL UNIQUE CHECK (numero > 0),
  clave_idempotencia TEXT    NOT NULL UNIQUE CHECK (length(clave_idempotencia) BETWEEN 8 AND 64),
  estado             TEXT    NOT NULL DEFAULT 'COMPLETADA'
                             CHECK (estado IN ('COMPLETADA', 'CANCELADA', 'DEVOLUCION_PARCIAL', 'DEVOLUCION_COMPLETA')),
  metodo_pago        TEXT    NOT NULL CHECK (metodo_pago IN ('EFECTIVO', 'TRANSFERENCIA', 'TARJETA')),
  total_centavos     INTEGER NOT NULL CHECK (total_centavos > 0),
  -- Solo en efectivo y opcional: con cuánto pagó el cliente, para el vuelto.
  paga_con_centavos  INTEGER CHECK (paga_con_centavos IS NULL OR (metodo_pago = 'EFECTIVO' AND paga_con_centavos >= total_centavos)),
  sesion_caja_id     INTEGER NOT NULL REFERENCES sesiones_caja (id) ON DELETE RESTRICT,
  rol                TEXT    NOT NULL CHECK (rol IN ('OWNER', 'EMPLOYEE')),
  creado_en          TEXT    NOT NULL
) STRICT;

CREATE INDEX ventas_fecha ON ventas (creado_en);
CREATE INDEX ventas_sesion ON ventas (sesion_caja_id);

CREATE TABLE items_venta (
  id                       INTEGER PRIMARY KEY,
  venta_id                 INTEGER NOT NULL REFERENCES ventas (id) ON DELETE RESTRICT,
  producto_id              INTEGER NOT NULL REFERENCES productos (id) ON DELETE RESTRICT,
  -- Datos del producto al momento de vender: no cambian aunque después se edite el producto.
  codigo                   TEXT    NOT NULL,
  nombre                   TEXT    NOT NULL,
  unidad                   TEXT    NOT NULL CHECK (unidad IN ('UNIDAD', 'KG')),
  precio_unitario_centavos INTEGER NOT NULL CHECK (precio_unitario_centavos > 0),
  cantidad                 INTEGER NOT NULL CHECK (cantidad > 0),
  subtotal_centavos        INTEGER NOT NULL CHECK (subtotal_centavos > 0),
  cantidad_devuelta        INTEGER NOT NULL DEFAULT 0 CHECK (cantidad_devuelta BETWEEN 0 AND cantidad),
  CHECK (unidad = 'KG' OR cantidad % 1000 = 0)
) STRICT;

CREATE INDEX items_venta_venta ON items_venta (venta_id);
CREATE INDEX items_venta_producto ON items_venta (producto_id);

ALTER TABLE movimientos_stock ADD COLUMN venta_id INTEGER REFERENCES ventas (id);
CREATE INDEX movimientos_stock_venta ON movimientos_stock (venta_id) WHERE venta_id IS NOT NULL;

CREATE TRIGGER movimientos_stock_venta_con_referencia
BEFORE INSERT ON movimientos_stock
WHEN (NEW.tipo IN ('VENTA', 'DEVOLUCION', 'CANCELACION')) <> (NEW.venta_id IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'MOVIMIENTO_SIN_VENTA');
END;

CREATE TRIGGER ventas_sin_borrado
BEFORE DELETE ON ventas
BEGIN
  SELECT RAISE(ABORT, 'VENTA_INMUTABLE');
END;

CREATE TRIGGER ventas_solo_cambia_estado
BEFORE UPDATE ON ventas
WHEN NEW.id IS NOT OLD.id OR NEW.numero IS NOT OLD.numero OR NEW.clave_idempotencia IS NOT OLD.clave_idempotencia
  OR NEW.metodo_pago IS NOT OLD.metodo_pago OR NEW.total_centavos IS NOT OLD.total_centavos
  OR NEW.paga_con_centavos IS NOT OLD.paga_con_centavos OR NEW.sesion_caja_id IS NOT OLD.sesion_caja_id
  OR NEW.rol IS NOT OLD.rol OR NEW.creado_en IS NOT OLD.creado_en
BEGIN
  SELECT RAISE(ABORT, 'VENTA_INMUTABLE');
END;

CREATE TRIGGER items_venta_sin_borrado
BEFORE DELETE ON items_venta
BEGIN
  SELECT RAISE(ABORT, 'VENTA_INMUTABLE');
END;

CREATE TRIGGER items_venta_solo_devoluciones
BEFORE UPDATE ON items_venta
WHEN NEW.id IS NOT OLD.id OR NEW.venta_id IS NOT OLD.venta_id OR NEW.producto_id IS NOT OLD.producto_id
  OR NEW.codigo IS NOT OLD.codigo OR NEW.nombre IS NOT OLD.nombre OR NEW.unidad IS NOT OLD.unidad
  OR NEW.precio_unitario_centavos IS NOT OLD.precio_unitario_centavos OR NEW.cantidad IS NOT OLD.cantidad
  OR NEW.subtotal_centavos IS NOT OLD.subtotal_centavos OR NEW.cantidad_devuelta < OLD.cantidad_devuelta
BEGIN
  SELECT RAISE(ABORT, 'VENTA_INMUTABLE');
END;

-- Toda venta pertenece a la caja abierta (decisión 6: no se vende con la caja cerrada).
CREATE TRIGGER ventas_solo_caja_abierta
BEFORE INSERT ON ventas
WHEN (SELECT estado FROM sesiones_caja WHERE id = NEW.sesion_caja_id) IS NOT 'ABIERTA'
BEGIN
  SELECT RAISE(ABORT, 'CAJA_CERRADA');
END;
