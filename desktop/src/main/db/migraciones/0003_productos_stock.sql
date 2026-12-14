-- Etapa 3: categorías, productos y movimientos de stock.
--
-- Reglas que la base garantiza por sí misma, aunque un servicio tuviera un error:
--   * El stock de un producto solo cambia insertando un movimiento.
--   * Cada movimiento encadena con el anterior: stock_anterior = stock actual del producto
--     y stock_resultante = stock_anterior + cantidad. Así, el stock siempre es la suma de
--     los movimientos del producto.
--   * El stock nunca queda negativo.
--   * Los movimientos no se modifican ni se borran: un error se corrige con otro movimiento.
-- Cantidades en milésimas (1 unidad = 1000; 1 kg = 1000) e importes en centavos.

CREATE TABLE categorias (
  id        INTEGER PRIMARY KEY,
  nombre    TEXT    NOT NULL COLLATE NOCASE UNIQUE CHECK (length(nombre) BETWEEN 1 AND 40),
  creado_en TEXT    NOT NULL
) STRICT;

CREATE TABLE productos (
  id              INTEGER PRIMARY KEY,
  codigo          TEXT    NOT NULL COLLATE NOCASE UNIQUE CHECK (length(codigo) BETWEEN 1 AND 32),
  nombre          TEXT    NOT NULL CHECK (length(nombre) BETWEEN 1 AND 80),
  descripcion     TEXT             CHECK (descripcion IS NULL OR length(descripcion) <= 200),
  categoria_id    INTEGER          REFERENCES categorias (id) ON DELETE RESTRICT,
  unidad          TEXT    NOT NULL CHECK (unidad IN ('UNIDAD', 'KG')),
  precio_centavos INTEGER NOT NULL CHECK (precio_centavos > 0),
  stock           INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  stock_minimo    INTEGER          CHECK (stock_minimo IS NULL OR stock_minimo >= 0),
  activo          INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  -- Baja lógica: el producto tiene historial y no puede borrarse.
  eliminado_en    TEXT,
  creado_en       TEXT    NOT NULL,
  actualizado_en  TEXT    NOT NULL,
  -- Por unidad, el stock y el mínimo son unidades enteras.
  CHECK (unidad = 'KG' OR (stock % 1000 = 0 AND (stock_minimo IS NULL OR stock_minimo % 1000 = 0)))
) STRICT;

CREATE INDEX productos_nombre ON productos (nombre COLLATE NOCASE);
CREATE INDEX productos_categoria ON productos (categoria_id);

-- Códigos de barras adicionales: tabla del modelo aprobado, la usa la versión Premium.
CREATE TABLE codigos_barras (
  producto_id INTEGER NOT NULL REFERENCES productos (id) ON DELETE CASCADE,
  codigo      TEXT    NOT NULL COLLATE NOCASE UNIQUE CHECK (length(codigo) BETWEEN 1 AND 32),
  PRIMARY KEY (producto_id, codigo)
) STRICT;

CREATE TABLE movimientos_stock (
  id               INTEGER PRIMARY KEY,
  producto_id      INTEGER NOT NULL REFERENCES productos (id) ON DELETE RESTRICT,
  tipo             TEXT    NOT NULL CHECK (tipo IN ('INGRESO', 'AJUSTE_MANUAL', 'VENTA', 'CORRECCION', 'DEVOLUCION', 'CANCELACION')),
  cantidad         INTEGER NOT NULL CHECK (cantidad <> 0),
  stock_anterior   INTEGER NOT NULL CHECK (stock_anterior >= 0),
  stock_resultante INTEGER NOT NULL CHECK (stock_resultante >= 0),
  motivo           TEXT             CHECK (motivo IS NULL OR length(motivo) <= 200),
  -- Movimiento corregido (CORRECCION) o, desde la etapa 5, la venta o devolución que lo originó.
  referencia_id    INTEGER          REFERENCES movimientos_stock (id),
  rol              TEXT    NOT NULL CHECK (rol IN ('OWNER', 'EMPLOYEE')),
  creado_en        TEXT    NOT NULL,
  CHECK (stock_resultante = stock_anterior + cantidad),
  CHECK (tipo <> 'INGRESO' OR cantidad > 0),
  CHECK (tipo <> 'VENTA' OR cantidad < 0),
  CHECK (tipo NOT IN ('DEVOLUCION', 'CANCELACION') OR cantidad > 0),
  CHECK (tipo NOT IN ('AJUSTE_MANUAL', 'CORRECCION') OR motivo IS NOT NULL),
  CHECK ((tipo = 'CORRECCION') = (referencia_id IS NOT NULL) OR tipo IN ('VENTA', 'DEVOLUCION', 'CANCELACION'))
) STRICT;

CREATE INDEX movimientos_stock_producto ON movimientos_stock (producto_id, id);
CREATE INDEX movimientos_stock_fecha ON movimientos_stock (creado_en);
CREATE INDEX movimientos_stock_referencia ON movimientos_stock (referencia_id) WHERE referencia_id IS NOT NULL;

-- Un producto nace sin stock: el stock inicial es su primer movimiento.
CREATE TRIGGER productos_nacen_sin_stock
BEFORE INSERT ON productos
WHEN NEW.stock <> 0
BEGIN
  SELECT RAISE(ABORT, 'STOCK_SOLO_POR_MOVIMIENTOS');
END;

-- Cada movimiento parte del stock actual del producto.
CREATE TRIGGER movimientos_stock_encadenados
BEFORE INSERT ON movimientos_stock
WHEN NEW.stock_anterior IS NOT (SELECT stock FROM productos WHERE id = NEW.producto_id)
BEGIN
  SELECT RAISE(ABORT, 'STOCK_DESACTUALIZADO');
END;

-- Insertar el movimiento actualiza el stock del producto.
CREATE TRIGGER movimientos_stock_aplicar
AFTER INSERT ON movimientos_stock
BEGIN
  UPDATE productos SET stock = NEW.stock_resultante WHERE id = NEW.producto_id;
END;

-- Ningún otro camino cambia el stock: debe coincidir con el último movimiento.
CREATE TRIGGER productos_stock_solo_por_movimientos
BEFORE UPDATE OF stock ON productos
WHEN NEW.stock IS NOT COALESCE(
  (SELECT stock_resultante FROM movimientos_stock WHERE producto_id = NEW.id ORDER BY id DESC LIMIT 1), 0)
BEGIN
  SELECT RAISE(ABORT, 'STOCK_SOLO_POR_MOVIMIENTOS');
END;

CREATE TRIGGER movimientos_stock_sin_cambios
BEFORE UPDATE ON movimientos_stock
BEGIN
  SELECT RAISE(ABORT, 'MOVIMIENTOS_INMUTABLES');
END;

CREATE TRIGGER movimientos_stock_sin_borrado
BEFORE DELETE ON movimientos_stock
BEGIN
  SELECT RAISE(ABORT, 'MOVIMIENTOS_INMUTABLES');
END;
