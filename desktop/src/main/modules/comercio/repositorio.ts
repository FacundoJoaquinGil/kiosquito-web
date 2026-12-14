import type { Base } from '../../db/conexion';
import type { DatosComercio, Rol } from '../../../shared/contratos';

interface FilaComercio {
  nombre: string;
  propietario: string;
  cuit: string | null;
  direccion: string | null;
  telefono: string | null;
}

interface FilaUsuario {
  hash_contrasena: string;
  hash_recuperacion: string | null;
}

/** Acceso a las tablas comercio y usuarios. Sin reglas de negocio: solo SQL. */
export class RepositorioComercio {
  private readonly sql;

  constructor(private readonly db: Base) {
    this.sql = {
      comercio: db.prepare<[], FilaComercio>(
        'SELECT nombre, propietario, cuit, direccion, telefono FROM comercio WHERE id = 1',
      ),
      cantidadUsuarios: db.prepare<[], { cantidad: number }>('SELECT count(*) AS cantidad FROM usuarios'),
      insertarComercio: db.prepare(
        `INSERT INTO comercio (id, nombre, propietario, cuit, direccion, telefono, creado_en, actualizado_en)
         VALUES (1, @nombre, @propietario, @cuit, @direccion, @telefono, @ahora, @ahora)`,
      ),
      actualizarComercio: db.prepare(
        `UPDATE comercio SET nombre = @nombre, propietario = @propietario, cuit = @cuit,
           direccion = @direccion, telefono = @telefono, actualizado_en = @ahora
         WHERE id = 1`,
      ),
      insertarUsuario: db.prepare(
        `INSERT INTO usuarios (rol, hash_contrasena, hash_recuperacion, actualizado_en)
         VALUES (@rol, @hashContrasena, @hashRecuperacion, @ahora)`,
      ),
      usuario: db.prepare<[Rol], FilaUsuario>(
        'SELECT hash_contrasena, hash_recuperacion FROM usuarios WHERE rol = ?',
      ),
      cambiarContrasena: db.prepare(
        'UPDATE usuarios SET hash_contrasena = @hash, actualizado_en = @ahora WHERE rol = @rol',
      ),
      cambiarCodigo: db.prepare(
        "UPDATE usuarios SET hash_recuperacion = @hash, actualizado_en = @ahora WHERE rol = 'OWNER'",
      ),
      cambiarRecuperacion: db.prepare(
        "UPDATE usuarios SET hash_contrasena = @hashContrasena, hash_recuperacion = @hashRecuperacion, actualizado_en = @ahora WHERE rol = 'OWNER'",
      ),
    };
  }

  /** Configurado = existe el comercio y los dos usuarios (se crean juntos en una transacción). */
  configurado(): boolean {
    return this.sql.comercio.get() !== undefined && (this.sql.cantidadUsuarios.get()?.cantidad ?? 0) === 2;
  }

  obtener(): DatosComercio | undefined {
    return this.sql.comercio.get();
  }

  /** Alta inicial atómica: comercio + propietario + empleado, o nada. */
  crear(datos: {
    comercio: DatosComercio;
    hashPropietario: string;
    hashEmpleado: string;
    hashRecuperacion: string;
    ahora: string;
  }): boolean {
    return this.db.transaction(() => {
      if (this.sql.comercio.get() !== undefined) return false;
      this.sql.insertarComercio.run({ ...datos.comercio, ahora: datos.ahora });
      this.sql.insertarUsuario.run({
        rol: 'OWNER',
        hashContrasena: datos.hashPropietario,
        hashRecuperacion: datos.hashRecuperacion,
        ahora: datos.ahora,
      });
      this.sql.insertarUsuario.run({
        rol: 'EMPLOYEE',
        hashContrasena: datos.hashEmpleado,
        hashRecuperacion: null,
        ahora: datos.ahora,
      });
      return true;
    }).immediate();
  }

  actualizar(comercio: DatosComercio, ahora: string): void {
    this.sql.actualizarComercio.run({ ...comercio, ahora });
  }

  usuario(rol: Rol): FilaUsuario | undefined {
    return this.sql.usuario.get(rol);
  }

  cambiarContrasena(rol: Rol, hash: string, ahora: string): void {
    this.sql.cambiarContrasena.run({ rol, hash, ahora });
  }

  cambiarCodigoRecuperacion(hash: string, ahora: string): void {
    this.sql.cambiarCodigo.run({ hash, ahora });
  }

  /** Recuperación: nueva contraseña y nuevo código en una sola escritura (el código usado deja de servir). */
  restablecerPropietario(hashContrasena: string, hashRecuperacion: string, ahora: string): void {
    this.sql.cambiarRecuperacion.run({ hashContrasena, hashRecuperacion, ahora });
  }
}
