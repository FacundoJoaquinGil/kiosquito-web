-- Etapa 6: cancelaciones y devoluciones.
--
-- Cancelación: anula la venta entera. Devolución: devuelve parte o todo, por ítem.
-- Las dos se registran igual: una fila en devoluciones (con su clave de idempotencia,
-- motivo, importe y medio de pago original) y una fila por ítem devuelto.
--
-- La base garantiza:
--   * De un ítem nunca se devuelve más de lo vendido: cada ítem devuelto suma a
--     items_venta.cantidad_devuelta, que tiene CHECK (cantidad_devuelta <= cantidad).
--   * El importe devuelto de un ítem nunca supera su subtotal.
--   * El ítem devuelto pertenece a la venta de la devolución.
--   * Devoluciones e ítems no se borran ni se modifican; de una devolución solo puede
--     marcarse, una vez, que el reintegro se entregó.
--   * En efectivo el reintegro sale de la caja abierta y se considera entregado.

CREATE TABLE devoluciones (
  id                      INTEGER PRIMARY KEY,
  venta_id                INTEGER NOT NULL REFERENCES ventas (id) ON DELETE RESTRICT,
  tipo                    TEXT    NOT NULL CHECK (tipo IN ('CANCELACION', 'DEVOLUCION')),
  clave_idempotencia      TEXT    NOT NULL UNIQUE CHECK (length(clave_idempotencia) BETWEEN 8 AND 64),
  motivo                  TEXT    NOT NULL CHECK (length(motivo) BETWEEN 1 AND 150),
  importe_centavos        INTEGER NOT NULL CHECK (importe_centavos > 0),
  -- Medio de pago de la venta: el reintegro se hace por el mismo medio.
  metodo_pago             TEXT    NOT NULL CHECK (metodo_pago IN ('EFECTIVO', 'TRANSFERENCIA', 'TARJETA')),
  reintegro_entregado     INTEGER NOT NULL CHECK (reintegro_entregado IN (0, 1)),
  reintegro_entregado_en  TEXT,
  sesion_caja_id          INTEGER REFERENCES sesiones_caja (id),
  rol                     TEXT    NOT NULL CHECK (rol IN ('OWNER', 'EMPLOYEE')),
  creado_en               TEXT    NOT NULL,
  CHECK ((reintegro_entregado = 1) = (reintegro_entregado_en IS NOT NULL)),
  CHECK (metodo_pago <> 'EFECTIVO' OR (reintegro_entregado = 1 AND sesion_caja_id IS NOT NULL)),
  CHECK (metodo_pago = 'EFECTIVO' OR sesion_caja_id IS NULL)
) STRICT;

CREATE INDEX devoluciones_venta ON devoluciones (venta_id);
CREATE INDEX devoluciones_fecha ON devoluciones (creado_en);

CREATE TABLE items_devolucion (
  id               INTEGER PRIMARY KEY,
  devolucion_id    INTEGER NOT NULL REFERENCES devoluciones (id) ON DELETE RESTRICT,
  item_venta_id    INTEGER NOT NULL REFERENCES items_venta (id) ON DELETE RESTRICT,
  cantidad         INTEGER NOT NULL CHECK (cantidad > 0),
  importe_centavos INTEGER NOT NULL CHECK (importe_centavos >= 0),
  -- Si la mercadería vuelve al stock (no, por ejemplo, si vino vencida o rota).
  repone_stock     INTEGER NOT NULL CHECK (repone_stock IN (0, 1)),
  UNIQUE (devolucion_id, item_venta_id)
) STRICT;

CREATE INDEX items_devolucion_item ON items_devolucion (item_venta_id);

CREATE TRIGGER items_devolucion_misma_venta
BEFORE INSERT ON items_devolucion
WHEN (SELECT venta_id FROM items_venta WHERE id = NEW.item_venta_id)
  IS NOT (SELECT venta_id FROM devoluciones WHERE id = NEW.devolucion_id)
BEGIN
  SELECT RAISE(ABORT, 'ITEM_DE_OTRA_VENTA');
END;

CREATE TRIGGER items_devolucion_importe_maximo
BEFORE INSERT ON items_devolucion
WHEN NEW.importe_centavos
  + COALESCE((SELECT sum(importe_centavos) FROM items_devolucion WHERE item_venta_id = NEW.item_venta_id), 0)
  > (SELECT subtotal_centavos FROM items_venta WHERE id = NEW.item_venta_id)
BEGIN
  SELECT RAISE(ABORT, 'IMPORTE_DEVUELTO_EXCEDIDO');
END;

-- La cantidad devuelta del ítem se acumula acá; su CHECK impide devolver más de lo vendido.
CREATE TRIGGER items_devolucion_acumular
AFTER INSERT ON items_devolucion
BEGIN
  UPDATE items_venta SET cantidad_devuelta = cantidad_devuelta + NEW.cantidad WHERE id = NEW.item_venta_id;
END;

CREATE TRIGGER items_devolucion_sin_cambios
BEFORE UPDATE ON items_devolucion
BEGIN
  SELECT RAISE(ABORT, 'DEVOLUCION_INMUTABLE');
END;

CREATE TRIGGER items_devolucion_sin_borrado
BEFORE DELETE ON items_devolucion
BEGIN
  SELECT RAISE(ABORT, 'DEVOLUCION_INMUTABLE');
END;

CREATE TRIGGER devoluciones_sin_borrado
BEFORE DELETE ON devoluciones
BEGIN
  SELECT RAISE(ABORT, 'DEVOLUCION_INMUTABLE');
END;

-- Lo único que cambia de una devolución: el reintegro pasa de pendiente a entregado.
CREATE TRIGGER devoluciones_solo_entrega
BEFORE UPDATE ON devoluciones
WHEN NEW.id IS NOT OLD.id OR NEW.venta_id IS NOT OLD.venta_id OR NEW.tipo IS NOT OLD.tipo
  OR NEW.clave_idempotencia IS NOT OLD.clave_idempotencia OR NEW.motivo IS NOT OLD.motivo
  OR NEW.importe_centavos IS NOT OLD.importe_centavos OR NEW.metodo_pago IS NOT OLD.metodo_pago
  OR NEW.sesion_caja_id IS NOT OLD.sesion_caja_id OR NEW.rol IS NOT OLD.rol OR NEW.creado_en IS NOT OLD.creado_en
  OR OLD.reintegro_entregado = 1 OR NEW.reintegro_entregado <> 1
BEGIN
  SELECT RAISE(ABORT, 'DEVOLUCION_INMUTABLE');
END;
