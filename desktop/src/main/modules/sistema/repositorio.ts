import type { Base } from '../../db/conexion';

/** Acceso a la tabla app_meta (pares clave-valor internos de la aplicación). */
export class RepositorioSistema {
  private readonly leer;
  private readonly escribir;

  constructor(db: Base) {
    this.leer = db.prepare<[string], { valor: string }>('SELECT valor FROM app_meta WHERE clave = ?');
    this.escribir = db.prepare<[string, string]>(
      'INSERT INTO app_meta (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor',
    );
  }

  obtener(clave: string): string | undefined {
    return this.leer.get(clave)?.valor;
  }

  guardar(clave: string, valor: string): void {
    this.escribir.run(clave, valor);
  }
}
