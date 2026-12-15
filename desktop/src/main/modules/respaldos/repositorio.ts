import type { EstadoRespaldo, RespaldoRegistrado, TipoRespaldo } from '../../../shared/modelos';
import type { Base } from '../../db/conexion';
import type { Llavero } from './llavero';

export interface ConfigRespaldos {
  llavero: Llavero;
  carpeta: string | null;
  automatico: boolean;
}

interface FilaRespaldo {
  id: number;
  tipo: TipoRespaldo;
  iniciado_en: string;
  estado: EstadoRespaldo;
  archivo: string | null;
  carpeta: string | null;
  tamano_bytes: number | null;
  sha256: string | null;
  error: string | null;
}

export type RespaldoCompleto = RespaldoRegistrado & { sha256: string | null };

function aModelo(fila: FilaRespaldo): RespaldoCompleto {
  return {
    id: fila.id,
    tipo: fila.tipo,
    iniciadoEn: fila.iniciado_en,
    estado: fila.estado,
    archivo: fila.archivo,
    carpeta: fila.carpeta,
    tamanoBytes: fila.tamano_bytes,
    error: fila.error,
    sha256: fila.sha256,
  };
}

export class RepositorioRespaldos {
  constructor(private readonly db: Base) {}

  config(): ConfigRespaldos | null {
    const fila = this.db
      .prepare<[], { llavero: string; carpeta: string | null; automatico: number }>(
        'SELECT llavero, carpeta, automatico FROM config_respaldos WHERE id = 1',
      )
      .get();
    return fila ? { llavero: JSON.parse(fila.llavero) as Llavero, carpeta: fila.carpeta, automatico: fila.automatico === 1 } : null;
  }

  crearConfig(llavero: Llavero, ahora: string): void {
    this.db
      .prepare('INSERT INTO config_respaldos (id, llavero, carpeta, automatico, creado_en, actualizado_en) VALUES (1, ?, NULL, 1, ?, ?)')
      .run(JSON.stringify(llavero), ahora, ahora);
  }

  guardarLlavero(llavero: Llavero, ahora: string): void {
    this.db.prepare('UPDATE config_respaldos SET llavero = ?, actualizado_en = ? WHERE id = 1').run(JSON.stringify(llavero), ahora);
  }

  guardarCarpeta(carpeta: string | null, ahora: string): void {
    this.db.prepare('UPDATE config_respaldos SET carpeta = ?, actualizado_en = ? WHERE id = 1').run(carpeta, ahora);
  }

  guardarAutomatico(automatico: boolean, ahora: string): void {
    this.db.prepare('UPDATE config_respaldos SET automatico = ?, actualizado_en = ? WHERE id = 1').run(automatico ? 1 : 0, ahora);
  }

  iniciar(tipo: TipoRespaldo, ahora: string): number {
    return Number(
      this.db.prepare("INSERT INTO respaldos (tipo, iniciado_en, estado) VALUES (?, ?, 'EN_CURSO')").run(tipo, ahora).lastInsertRowid,
    );
  }

  terminar(
    id: number,
    datos: { estado: EstadoRespaldo; archivo?: string | null; carpeta?: string | null; tamanoBytes?: number | null; sha256?: string | null; error?: string | null },
    ahora: string,
  ): void {
    this.db
      .prepare(
        `UPDATE respaldos SET estado = ?, archivo = ?, carpeta = ?, tamano_bytes = ?, sha256 = ?, error = ?, terminado_en = ?
         WHERE id = ?`,
      )
      .run(
        datos.estado,
        datos.archivo ?? null,
        datos.carpeta ?? null,
        datos.tamanoBytes ?? null,
        datos.sha256 ?? null,
        datos.error ?? null,
        ahora,
        id,
      );
  }

  moverA(id: number, carpeta: string, ahora: string): void {
    this.db.prepare("UPDATE respaldos SET estado = 'OK', carpeta = ?, terminado_en = ? WHERE id = ?").run(carpeta, ahora, id);
  }

  marcarRotado(id: number): void {
    this.db.prepare("UPDATE respaldos SET estado = 'ROTADO' WHERE id = ?").run(id);
  }

  /** Copias que quedaron a medias por un corte: se informan como error. */
  cerrarInterrumpidas(ahora: string): number {
    return this.db
      .prepare("UPDATE respaldos SET estado = 'ERROR', error = 'Se interrumpió (la PC se apagó o se cerró el programa)', terminado_en = ? WHERE estado = 'EN_CURSO'")
      .run(ahora).changes;
  }

  obtener(id: number): RespaldoCompleto | undefined {
    const fila = this.db.prepare<[number], FilaRespaldo>('SELECT * FROM respaldos WHERE id = ?').get(id);
    return fila ? aModelo(fila) : undefined;
  }

  ultimas(limite: number): RespaldoCompleto[] {
    return this.db
      .prepare<[number], FilaRespaldo>('SELECT * FROM respaldos ORDER BY iniciado_en DESC, id DESC LIMIT ?')
      .all(limite)
      .map(aModelo);
  }

  pendientes(): RespaldoCompleto[] {
    return this.db
      .prepare<[], FilaRespaldo>("SELECT * FROM respaldos WHERE estado = 'PENDIENTE' ORDER BY id")
      .all()
      .map(aModelo);
  }

  /** Copias automáticas correctas en una carpeta, de la más nueva a la más vieja. */
  automaticasEn(carpeta: string): RespaldoCompleto[] {
    return this.db
      .prepare<[string], FilaRespaldo>(
        "SELECT * FROM respaldos WHERE tipo = 'AUTOMATICO' AND estado = 'OK' AND carpeta = ? ORDER BY iniciado_en DESC, id DESC",
      )
      .all(carpeta)
      .map(aModelo);
  }

  /** Última copia guardada (en su carpeta o pendiente de pasar al pendrive). */
  ultimaCorrecta(): string | null {
    return (
      this.db
        .prepare<[], { f: string | null }>("SELECT max(iniciado_en) AS f FROM respaldos WHERE estado IN ('OK', 'PENDIENTE', 'ROTADO')")
        .get()?.f ?? null
    );
  }

  ultimoIntento(): string | null {
    return this.db.prepare<[], { f: string | null }>('SELECT max(iniciado_en) AS f FROM respaldos').get()?.f ?? null;
  }
}
