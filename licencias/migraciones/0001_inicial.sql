-- Servidor de licencias de Kiosquito: esquema inicial.
--
-- Reglas del negocio (decididas el 15/12/2026) que la base hace cumplir:
--   * Una licencia se activa en una sola PC, para siempre: activaciones tiene como clave la licencia
--     y no se puede borrar ni cambiar de licencia.
--   * Nada se borra: ni licencias, ni activaciones, ni pruebas, ni el registro de eventos.
--   * La clave de licencia no se guarda: solo su hash y los últimos caracteres para reconocerla.

CREATE TABLE clientes (
  id         BIGSERIAL PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND position('@' IN email) > 1),
  nombre     TEXT,
  cuit       TEXT,
  creado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE licencias (
  id                 UUID PRIMARY KEY,
  cliente_id         BIGINT NOT NULL REFERENCES clientes (id),
  clave_hash         TEXT NOT NULL UNIQUE,
  clave_final        TEXT NOT NULL,
  tipo               TEXT NOT NULL CHECK (tipo IN ('NUEVA', 'ADICIONAL')),
  edicion            TEXT NOT NULL CHECK (edicion IN ('MVP', 'PREMIUM')),
  origen             TEXT NOT NULL CHECK (origen IN ('PANEL', 'API')),
  nota               TEXT,
  creada_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  revocada_en        TIMESTAMPTZ,
  motivo_revocacion  TEXT,
  CHECK ((revocada_en IS NULL) = (motivo_revocacion IS NULL))
);
CREATE INDEX licencias_por_cliente ON licencias (cliente_id);

CREATE TABLE activaciones (
  licencia_id         UUID PRIMARY KEY REFERENCES licencias (id),
  huella_placa        TEXT,
  huella_cpu          TEXT,
  huella_disco        TEXT,
  variante            TEXT,
  version_app         TEXT,
  activada_en         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultima_revision_en  TIMESTAMPTZ
);
CREATE INDEX activaciones_placa ON activaciones (huella_placa);
CREATE INDEX activaciones_cpu ON activaciones (huella_cpu);
CREATE INDEX activaciones_disco ON activaciones (huella_disco);

CREATE TABLE pruebas (
  id                  UUID PRIMARY KEY,
  email               TEXT NOT NULL CHECK (email = lower(email)),
  huella_placa        TEXT,
  huella_cpu          TEXT,
  huella_disco        TEXT,
  variante            TEXT,
  version_app         TEXT,
  emitida_en          TIMESTAMPTZ NOT NULL,
  vence_en            TIMESTAMPTZ NOT NULL CHECK (vence_en > emitida_en),
  extendida_en        TIMESTAMPTZ,
  ultima_revision_en  TIMESTAMPTZ
);
CREATE INDEX pruebas_placa ON pruebas (huella_placa);
CREATE INDEX pruebas_cpu ON pruebas (huella_cpu);
CREATE INDEX pruebas_disco ON pruebas (huella_disco);
CREATE INDEX pruebas_email ON pruebas (email);

CREATE TABLE administradores (
  id               BIGSERIAL PRIMARY KEY,
  usuario          TEXT NOT NULL UNIQUE,
  hash_contrasena  TEXT NOT NULL,
  creado_en        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE eventos (
  id       BIGSERIAL PRIMARY KEY,
  en       TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor    TEXT NOT NULL,
  tipo     TEXT NOT NULL,
  detalle  JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE FUNCTION sin_borrar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'REGISTRO_INMUTABLE: % no se borra', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER licencias_sin_borrar BEFORE DELETE ON licencias FOR EACH ROW EXECUTE FUNCTION sin_borrar();
CREATE TRIGGER activaciones_sin_borrar BEFORE DELETE ON activaciones FOR EACH ROW EXECUTE FUNCTION sin_borrar();
CREATE TRIGGER pruebas_sin_borrar BEFORE DELETE ON pruebas FOR EACH ROW EXECUTE FUNCTION sin_borrar();
CREATE TRIGGER eventos_sin_borrar BEFORE DELETE ON eventos FOR EACH ROW EXECUTE FUNCTION sin_borrar();

-- Una activación no cambia de PC ni de licencia: solo se anota la última revisión.
CREATE FUNCTION activacion_fija() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.licencia_id IS DISTINCT FROM OLD.licencia_id
     OR NEW.huella_placa IS DISTINCT FROM OLD.huella_placa
     OR NEW.huella_cpu IS DISTINCT FROM OLD.huella_cpu
     OR NEW.huella_disco IS DISTINCT FROM OLD.huella_disco
     OR NEW.activada_en IS DISTINCT FROM OLD.activada_en THEN
    RAISE EXCEPTION 'ACTIVACION_FIJA: una licencia no cambia de PC';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activaciones_fijas BEFORE UPDATE ON activaciones FOR EACH ROW EXECUTE FUNCTION activacion_fija();
