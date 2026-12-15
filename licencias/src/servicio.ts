/**
 * Reglas de licencias (decididas el 15/12/2026):
 *   - Una licencia, una PC, para siempre. Sin transferencias ni códigos de recuperación.
 *   - Volver a activar la misma clave en la misma PC (reinstalación) devuelve la misma licencia.
 *   - Quien ya tenía una licencia compra la siguiente como ADICIONAL (con descuento).
 *   - Prueba de 7 días por PC, con email obligatorio; la misma PC no puede volver a pedirla.
 *     Si la pide de nuevo mientras está vigente (reinstaló), recibe la misma prueba.
 *   - La extensión de una prueba la hace solo el administrador, una vez por PC.
 *   - Revisión: la app la intenta cuando hay Internet; devuelve el documento al día o la baja.
 */
import { randomUUID } from 'crypto';

import { z } from 'zod';

import { generarClave, hashDeClave, normalizarClave } from './claves.js';
import { enTransaccion, type Cliente, type Pool } from './db.js';
import { ErrorLicencias, errores } from './errores.js';
import type { DocumentoBaja, DocumentoLicencia, DocumentoPrueba, Firmante } from './firmas.js';
import { esMismaPc, esquemaHuella, type Huella } from './huella.js';

export const DIAS_PRUEBA = 7;
const DIA_MS = 24 * 60 * 60 * 1000;

const esquemaApp = z.object({
  version: z.string().max(40),
  variante: z.enum(['moderno', 'clasico']),
});

export const esquemaEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(200)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Email inválido');

export const esquemaActivar = z.object({ clave: z.string().max(60), huella: esquemaHuella, app: esquemaApp });
export const esquemaPrueba = z.object({ email: esquemaEmail, huella: esquemaHuella, app: esquemaApp });
export const esquemaRevisar = z.object({ documento: z.string().max(4000), huella: esquemaHuella });
export const esquemaEmitir = z.object({
  email: esquemaEmail,
  nombre: z.string().trim().max(120).nullable().optional(),
  cuit: z.string().trim().max(13).nullable().optional(),
  edicion: z.enum(['MVP', 'PREMIUM']).default('MVP'),
  nota: z.string().trim().max(300).nullable().optional(),
});

export interface Respuesta {
  documento: string;
  estado: 'VIGENTE' | 'BAJA';
}

interface FilaLicencia {
  id: string;
  tipo: 'NUEVA' | 'ADICIONAL';
  edicion: 'MVP' | 'PREMIUM';
  email: string;
  revocada_en: Date | null;
  motivo_revocacion: string | null;
}

interface FilaActivacion {
  huella_placa: string | null;
  huella_cpu: string | null;
  huella_disco: string | null;
  activada_en: Date;
}

interface FilaPrueba extends FilaActivacion {
  id: string;
  email: string;
  emitida_en: Date;
  vence_en: Date;
  extendida_en: Date | null;
}

const huellaDe = (fila: { huella_placa: string | null; huella_cpu: string | null; huella_disco: string | null }): Huella => ({
  placa: fila.huella_placa,
  cpu: fila.huella_cpu,
  disco: fila.huella_disco,
});

function validar<T>(esquema: z.ZodType<T>, datos: unknown): T {
  const resultado = esquema.safeParse(datos);
  if (!resultado.success) {
    if (resultado.error.issues.some((i) => i.message === 'Huella insuficiente')) throw errores.huella();
    if (resultado.error.issues.some((i) => i.message === 'Email inválido')) {
      throw new ErrorLicencias('EMAIL_INVALIDO', 'Escribí un email válido.');
    }
    throw errores.entrada();
  }
  return resultado.data;
}

class RechazoRegistrado extends Error {
  constructor(
    readonly error: ErrorLicencias,
    readonly tipo: string,
    readonly detalle: object,
  ) {
    super(error.message);
  }
}

export async function registrarEvento(cliente: Cliente | Pool, actor: string, tipo: string, detalle: object): Promise<void> {
  await cliente.query('INSERT INTO eventos (actor, tipo, detalle) VALUES ($1, $2, $3)', [actor, tipo, JSON.stringify(detalle)]);
}

export class ServicioLicencias {
  constructor(
    private readonly pool: Pool,
    private readonly firmante: Firmante,
    private readonly ahora: () => Date = () => new Date(),
  ) {}

  private documentoLicencia(fila: FilaLicencia, activacion: FilaActivacion): string {
    return this.firmante.firmar<DocumentoLicencia>({
      tipo: 'LICENCIA',
      id: fila.id,
      clase: fila.tipo,
      edicion: fila.edicion,
      cliente: fila.email,
      huella: huellaDe(activacion),
      activada: activacion.activada_en.toISOString(),
      emitido: this.ahora().toISOString(),
    });
  }

  private documentoPrueba(fila: FilaPrueba): string {
    return this.firmante.firmar<DocumentoPrueba>({
      tipo: 'PRUEBA',
      id: fila.id,
      email: fila.email,
      huella: huellaDe(fila),
      inicio: fila.emitida_en.toISOString(),
      vence: fila.vence_en.toISOString(),
      emitido: this.ahora().toISOString(),
    });
  }

  private documentoBaja(id: string, huella: Huella, motivo: string): string {
    return this.firmante.firmar<DocumentoBaja>({ tipo: 'BAJA', id, huella, motivo, emitido: this.ahora().toISOString() });
  }

  /* ---------------------------------------------------------------- */
  /* API pública (la usa la app)                                       */
  /* ---------------------------------------------------------------- */

  async activar(datos: unknown): Promise<Respuesta> {
    const entrada = validar(esquemaActivar, datos);
    const normalizada = normalizarClave(entrada.clave);
    if (normalizada === null) throw errores.claveInvalida();

    return this.conRegistroDeRechazos(() => enTransaccion(this.pool, async (cliente) => {
      const licencia = (
        await cliente.query<FilaLicencia>(
          `SELECT l.id, l.tipo, l.edicion, c.email, l.revocada_en, l.motivo_revocacion
             FROM licencias l JOIN clientes c ON c.id = l.cliente_id
            WHERE l.clave_hash = $1 FOR UPDATE OF l`,
          [hashDeClave(normalizada)],
        )
      ).rows[0];
      if (!licencia) throw errores.claveInvalida();
      if (licencia.revocada_en) throw errores.revocada();

      const existente = (
        await cliente.query<FilaActivacion>('SELECT * FROM activaciones WHERE licencia_id = $1', [licencia.id])
      ).rows[0];
      if (existente) {
        // Misma PC (reinstaló o cambió un componente): recibe de nuevo su licencia.
        if (!esMismaPc(huellaDe(existente), entrada.huella)) throw new RechazoRegistrado(errores.otraPc(), 'ACTIVACION_RECHAZADA_OTRA_PC', { licencia: licencia.id });
        await registrarEvento(cliente, 'app', 'REACTIVACION', { licencia: licencia.id, version: entrada.app.version });
        return { documento: this.documentoLicencia(licencia, existente), estado: 'VIGENTE' };
      }

      const activada = (
        await cliente.query<FilaActivacion>(
          `INSERT INTO activaciones (licencia_id, huella_placa, huella_cpu, huella_disco, variante, version_app, activada_en)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
          [
            licencia.id,
            entrada.huella.placa,
            entrada.huella.cpu,
            entrada.huella.disco,
            entrada.app.variante,
            entrada.app.version,
            this.ahora(),
          ],
        )
      ).rows[0]!;
      await registrarEvento(cliente, 'app', 'ACTIVACION', { licencia: licencia.id, variante: entrada.app.variante });
      return { documento: this.documentoLicencia(licencia, activada), estado: 'VIGENTE' };
    }));
  }

  /** Los rechazos se anotan fuera de la transacción, que se revierte al fallar. */
  private async conRegistroDeRechazos<T>(trabajo: () => Promise<T>): Promise<T> {
    try {
      return await trabajo();
    } catch (error) {
      if (error instanceof RechazoRegistrado) {
        await registrarEvento(this.pool, 'app', error.tipo, error.detalle);
        throw error.error;
      }
      throw error;
    }
  }

  async iniciarPrueba(datos: unknown): Promise<Respuesta> {
    const entrada = validar(esquemaPrueba, datos);
    return this.conRegistroDeRechazos(() => enTransaccion(this.pool, async (cliente) => {
      // Un pedido de prueba a la vez: dos pedidos simultáneos de la misma PC no crean dos pruebas.
      await cliente.query('SELECT pg_advisory_xact_lock(7001)');
      const { placa, cpu, disco } = entrada.huella;
      const candidatas = (
        await cliente.query<FilaPrueba>(
          `SELECT * FROM pruebas WHERE huella_placa = $1 OR huella_cpu = $2 OR huella_disco = $3 ORDER BY emitida_en`,
          [placa, cpu, disco],
        )
      ).rows.filter((p) => esMismaPc(huellaDe(p), entrada.huella));

      const ahora = this.ahora();
      const anterior = candidatas[0];
      if (anterior) {
        if (anterior.vence_en > ahora) {
          await registrarEvento(cliente, 'app', 'PRUEBA_REPETIDA_VIGENTE', { prueba: anterior.id, email: entrada.email });
          return { documento: this.documentoPrueba(anterior), estado: 'VIGENTE' };
        }
        throw new RechazoRegistrado(errores.pruebaUsada(), 'PRUEBA_RECHAZADA_USADA', { prueba: anterior.id, email: entrada.email });
      }

      const nueva = (
        await cliente.query<FilaPrueba>(
          `INSERT INTO pruebas (id, email, huella_placa, huella_cpu, huella_disco, variante, version_app, emitida_en, vence_en)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
          [
            randomUUID(),
            entrada.email,
            placa,
            cpu,
            disco,
            entrada.app.variante,
            entrada.app.version,
            ahora,
            new Date(ahora.getTime() + DIAS_PRUEBA * DIA_MS),
          ],
        )
      ).rows[0]!;
      await registrarEvento(cliente, 'app', 'PRUEBA', { prueba: nueva.id, email: entrada.email });
      return { documento: this.documentoPrueba(nueva), estado: 'VIGENTE' };
    }));
  }

  /** La app la intenta cuando hay Internet. Devuelve el documento al día (prueba extendida) o la baja. */
  async revisar(datos: unknown): Promise<Respuesta> {
    const entrada = validar(esquemaRevisar, datos);
    const documento = this.firmante.leer(entrada.documento);
    if (!documento || documento.tipo === 'BAJA') throw errores.documento();
    if (!esMismaPc(documento.huella, entrada.huella)) throw errores.documento();

    if (documento.tipo === 'LICENCIA') {
      const licencia = (
        await this.pool.query<FilaLicencia>(
          `SELECT l.id, l.tipo, l.edicion, c.email, l.revocada_en, l.motivo_revocacion
             FROM licencias l JOIN clientes c ON c.id = l.cliente_id WHERE l.id = $1`,
          [documento.id],
        )
      ).rows[0];
      const activacion = (
        await this.pool.query<FilaActivacion>('SELECT * FROM activaciones WHERE licencia_id = $1', [documento.id])
      ).rows[0];
      if (!licencia || !activacion || !esMismaPc(huellaDe(activacion), entrada.huella)) throw errores.documento();
      await this.pool.query('UPDATE activaciones SET ultima_revision_en = $2 WHERE licencia_id = $1', [licencia.id, this.ahora()]);
      if (licencia.revocada_en) {
        return { documento: this.documentoBaja(licencia.id, huellaDe(activacion), licencia.motivo_revocacion ?? ''), estado: 'BAJA' };
      }
      return { documento: this.documentoLicencia(licencia, activacion), estado: 'VIGENTE' };
    }

    const prueba = (await this.pool.query<FilaPrueba>('SELECT * FROM pruebas WHERE id = $1', [documento.id])).rows[0];
    if (!prueba) throw errores.documento();
    await this.pool.query('UPDATE pruebas SET ultima_revision_en = $2 WHERE id = $1', [prueba.id, this.ahora()]);
    return { documento: this.documentoPrueba(prueba), estado: 'VIGENTE' };
  }

  /* ---------------------------------------------------------------- */
  /* Administración (panel y API de emisión)                           */
  /* ---------------------------------------------------------------- */

  /** Emite una licencia. Si el cliente ya tenía otra, es ADICIONAL. La clave se muestra solo acá. */
  async emitir(datos: unknown, origen: 'PANEL' | 'API', actor: string): Promise<{ clave: string; licencia: LicenciaListada }> {
    const entrada = validar(esquemaEmitir, datos);
    const clave = generarClave();
    const id = await enTransaccion(this.pool, async (cliente) => {
      const fila = (
        await cliente.query<{ id: string }>(
          `INSERT INTO clientes (email, nombre, cuit) VALUES ($1, $2, $3)
           ON CONFLICT (email) DO UPDATE SET nombre = COALESCE(EXCLUDED.nombre, clientes.nombre),
                                            cuit = COALESCE(EXCLUDED.cuit, clientes.cuit)
           RETURNING id`,
          [entrada.email, entrada.nombre ?? null, entrada.cuit ?? null],
        )
      ).rows[0]!;
      await cliente.query('SELECT id FROM clientes WHERE id = $1 FOR UPDATE', [fila.id]);
      const previas = Number(
        (await cliente.query<{ n: string }>('SELECT count(*) AS n FROM licencias WHERE cliente_id = $1', [fila.id])).rows[0]?.n ?? 0,
      );
      const id = randomUUID();
      const normalizada = normalizarClave(clave)!;
      await cliente.query(
        `INSERT INTO licencias (id, cliente_id, clave_hash, clave_final, tipo, edicion, origen, nota, creada_en)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, fila.id, hashDeClave(normalizada), normalizada.slice(-5), previas > 0 ? 'ADICIONAL' : 'NUEVA', entrada.edicion, origen, entrada.nota ?? null, this.ahora()],
      );
      await registrarEvento(cliente, actor, 'EMISION', { licencia: id, email: entrada.email, tipo: previas > 0 ? 'ADICIONAL' : 'NUEVA' });
      return id;
    });
    return { clave, licencia: (await this.licencias(id))[0]! };
  }

  async revocar(id: string, motivo: string, actor: string): Promise<LicenciaListada> {
    const texto = motivo.trim();
    if (texto.length < 3 || texto.length > 300) throw new ErrorLicencias('ENTRADA_INVALIDA', 'Escribí el motivo de la baja.');
    if (!z.uuid().safeParse(id).success) throw errores.noEncontrada();
    await enTransaccion(this.pool, async (cliente) => {
      const fila = (await cliente.query<{ revocada_en: Date | null }>('SELECT revocada_en FROM licencias WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!fila) throw errores.noEncontrada();
      if (fila.revocada_en) throw errores.yaRevocada();
      await cliente.query('UPDATE licencias SET revocada_en = $2, motivo_revocacion = $3 WHERE id = $1', [id, this.ahora(), texto]);
      await registrarEvento(cliente, actor, 'BAJA', { licencia: id, motivo: texto });
    });
    return (await this.licencias(id))[0]!;
  }

  /** Extiende una prueba vencida o por vencer: 7 días más desde hoy (o desde el vencimiento, si es posterior). Una vez. */
  async extenderPrueba(id: string, actor: string): Promise<PruebaListada> {
    if (!z.uuid().safeParse(id).success) throw errores.noEncontrada();
    await enTransaccion(this.pool, async (cliente) => {
      const fila = (await cliente.query<FilaPrueba>('SELECT * FROM pruebas WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!fila) throw errores.noEncontrada();
      if (fila.extendida_en) throw errores.yaExtendida();
      const base = Math.max(this.ahora().getTime(), fila.vence_en.getTime());
      await cliente.query('UPDATE pruebas SET vence_en = $2, extendida_en = $3 WHERE id = $1', [
        id,
        new Date(base + DIAS_PRUEBA * DIA_MS),
        this.ahora(),
      ]);
      await registrarEvento(cliente, actor, 'PRUEBA_EXTENDIDA', { prueba: id, email: fila.email });
    });
    return (await this.pruebas(undefined, id))[0]!;
  }

  async licencias(id?: string, buscar?: string): Promise<LicenciaListada[]> {
    const filtro = buscar?.trim().toLowerCase() ?? '';
    const filas = await this.pool.query<FilaListado>(
      `SELECT l.id, l.tipo, l.edicion, l.origen, l.nota, l.clave_final, l.creada_en, l.revocada_en, l.motivo_revocacion,
              c.email, c.nombre, c.cuit, a.activada_en, a.ultima_revision_en, a.variante, a.version_app
         FROM licencias l JOIN clientes c ON c.id = l.cliente_id LEFT JOIN activaciones a ON a.licencia_id = l.id
        WHERE ($1::uuid IS NULL OR l.id = $1)
          AND ($2 = '' OR c.email LIKE '%' || $2 || '%' OR lower(coalesce(c.nombre, '')) LIKE '%' || $2 || '%'
               OR lower(l.clave_final) = right($2, 5) OR c.cuit LIKE '%' || $2 || '%')
        ORDER BY l.creada_en DESC LIMIT 200`,
      [id ?? null, filtro],
    );
    return filas.rows.map((f) => ({
      id: f.id,
      email: f.email,
      nombre: f.nombre,
      cuit: f.cuit,
      tipo: f.tipo,
      edicion: f.edicion,
      origen: f.origen,
      nota: f.nota,
      claveFinal: f.clave_final,
      creadaEn: f.creada_en.toISOString(),
      revocadaEn: f.revocada_en?.toISOString() ?? null,
      motivoRevocacion: f.motivo_revocacion,
      activadaEn: f.activada_en?.toISOString() ?? null,
      ultimaRevisionEn: f.ultima_revision_en?.toISOString() ?? null,
      variante: f.variante,
      versionApp: f.version_app,
    }));
  }

  async pruebas(buscar?: string, id?: string): Promise<PruebaListada[]> {
    const filtro = buscar?.trim().toLowerCase() ?? '';
    const filas = await this.pool.query<FilaPrueba & { variante: string | null; version_app: string | null; ultima_revision_en: Date | null }>(
      `SELECT * FROM pruebas WHERE ($1::uuid IS NULL OR id = $1) AND ($2 = '' OR email LIKE '%' || $2 || '%')
        ORDER BY emitida_en DESC LIMIT 200`,
      [id ?? null, filtro],
    );
    const ahora = this.ahora();
    return filas.rows.map((f) => ({
      id: f.id,
      email: f.email,
      inicio: f.emitida_en.toISOString(),
      vence: f.vence_en.toISOString(),
      vigente: f.vence_en > ahora,
      extendidaEn: f.extendida_en?.toISOString() ?? null,
      ultimaRevisionEn: f.ultima_revision_en?.toISOString() ?? null,
      variante: f.variante,
      versionApp: f.version_app,
    }));
  }

  async eventos(): Promise<Array<{ en: string; actor: string; tipo: string; detalle: unknown }>> {
    const filas = await this.pool.query<{ en: Date; actor: string; tipo: string; detalle: unknown }>(
      'SELECT en, actor, tipo, detalle FROM eventos ORDER BY id DESC LIMIT 200',
    );
    return filas.rows.map((f) => ({ ...f, en: f.en.toISOString() }));
  }
}

interface FilaListado {
  id: string;
  tipo: 'NUEVA' | 'ADICIONAL';
  edicion: 'MVP' | 'PREMIUM';
  origen: 'PANEL' | 'API';
  nota: string | null;
  clave_final: string;
  creada_en: Date;
  revocada_en: Date | null;
  motivo_revocacion: string | null;
  email: string;
  nombre: string | null;
  cuit: string | null;
  activada_en: Date | null;
  ultima_revision_en: Date | null;
  variante: string | null;
  version_app: string | null;
}

export interface LicenciaListada {
  id: string;
  email: string;
  nombre: string | null;
  cuit: string | null;
  tipo: 'NUEVA' | 'ADICIONAL';
  edicion: 'MVP' | 'PREMIUM';
  origen: 'PANEL' | 'API';
  nota: string | null;
  claveFinal: string;
  creadaEn: string;
  revocadaEn: string | null;
  motivoRevocacion: string | null;
  activadaEn: string | null;
  ultimaRevisionEn: string | null;
  variante: string | null;
  versionApp: string | null;
}

export interface PruebaListada {
  id: string;
  email: string;
  inicio: string;
  vence: string;
  vigente: boolean;
  extendidaEn: string | null;
  ultimaRevisionEn: string | null;
  variante: string | null;
  versionApp: string | null;
}
