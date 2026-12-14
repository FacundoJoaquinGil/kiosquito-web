-- Etapa 2: datos del comercio y usuarios.
-- Un solo comercio por instalación (id = 1) y un usuario por rol.
-- Las contraseñas y el código de recuperación se guardan solo como hash scrypt.

CREATE TABLE comercio (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  nombre         TEXT    NOT NULL CHECK (length(nombre) BETWEEN 1 AND 100),
  propietario    TEXT    NOT NULL CHECK (length(propietario) BETWEEN 1 AND 100),
  cuit           TEXT             CHECK (cuit IS NULL OR length(cuit) = 11),
  direccion      TEXT             CHECK (direccion IS NULL OR length(direccion) <= 150),
  telefono       TEXT             CHECK (telefono IS NULL OR length(telefono) <= 30),
  creado_en      TEXT    NOT NULL,
  actualizado_en TEXT    NOT NULL
) STRICT;

CREATE TABLE usuarios (
  rol               TEXT PRIMARY KEY CHECK (rol IN ('OWNER', 'EMPLOYEE')),
  hash_contrasena   TEXT NOT NULL,
  -- Solo el propietario tiene código de recuperación.
  hash_recuperacion TEXT CHECK (hash_recuperacion IS NULL OR rol = 'OWNER'),
  actualizado_en    TEXT NOT NULL
) STRICT;
