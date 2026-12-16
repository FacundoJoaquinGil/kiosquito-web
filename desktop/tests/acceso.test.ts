/**
 * Etapa 2: configuración inicial, ingreso por rol y permisos.
 * Se prueba a través del procesador IPC real con los servicios reales y una base real,
 * es decir, exactamente lo que recibiría un mensaje enviado desde la ventana.
 */
import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CANALES, type Canal } from '../src/shared/canales';
import { CONTRATOS, type Contrato } from '../src/shared/contratos';
import type { Resultado } from '../src/shared/errores';
import { esCuitValido, formatearCuit } from '../src/shared/validaciones';
import { abrirBase, type Base } from '../src/main/db/conexion';
import { MIGRACIONES } from '../src/main/db/migraciones';
import { migrar } from '../src/main/db/migrador';
import { crearProcesador } from '../src/main/ipc/procesador';
import { crearManejadores } from '../src/main/modules';
import { crearHash, normalizarCodigo, verificarHash } from '../src/main/modules/acceso/claves';
import { ServicioSistema } from '../src/main/modules/sistema/servicio';
import { Sesion } from '../src/main/sesion';
import { ENTORNO_PRUEBA, carpetaTemporal } from './ayudas';

const ORIGEN = { id: 1, url: 'app://kiosquito/index.html' };
const CONTRASENA_PROPIETARIO = 'mostrador-2026';
const CONTRASENA_EMPLEADO = 'caja7731';

const CONFIGURACION = {
  comercio: {
    nombre: 'Kiosco El Sol',
    propietario: 'María López',
    cuit: '20-12345678-6',
    direccion: 'San Martín 450, San Miguel de Tucumán',
    telefono: '381 555-1234',
  },
  contrasenaPropietario: CONTRASENA_PROPIETARIO,
  contrasenaEmpleado: CONTRASENA_EMPLEADO,
};

/** Una entrada válida para cada canal: así el rechazo prueba el permiso, no la validación. */
const ENTRADAS_VALIDAS: { [C in Canal]: unknown } = {
  'sistema:info': undefined,
  'comercio:estado': undefined,
  'comercio:configurar': CONFIGURACION,
  'comercio:obtener': undefined,
  'comercio:actualizar': { ...CONFIGURACION.comercio, nombre: 'Nombre cambiado por el empleado' },
  'acceso:perfil': undefined,
  'acceso:iniciarSesion': { rol: 'OWNER', contrasena: CONTRASENA_PROPIETARIO },
  'acceso:cerrarSesion': undefined,
  'acceso:cambiarContrasena': { rol: 'EMPLOYEE', nueva: '9999' },
  'acceso:recuperar': { codigo: 'XXXX-XXXX-XXXX-XXXX-XXXX', nueva: 'otra-clave-123' },
  'acceso:nuevoCodigo': { contrasena: CONTRASENA_PROPIETARIO },
  'categorias:listar': undefined,
  'categorias:crear': { nombre: 'Bebidas' },
  'categorias:renombrar': { id: 1, nombre: 'Gaseosas' },
  'categorias:eliminar': { id: 1 },
  'productos:listar': undefined,
  'productos:crear': {
    nombre: 'Alfajor',
    codigo: '',
    descripcion: '',
    categoriaId: null,
    unidadVenta: 'UNIDAD',
    precioCentavos: 120000,
    stockMinimoMilesimas: null,
    stockInicialMilesimas: 5000,
  },
  'productos:actualizar': {
    id: 1,
    nombre: 'Alfajor',
    codigo: 'ALF',
    descripcion: '',
    categoriaId: null,
    unidadVenta: 'UNIDAD',
    precioCentavos: 1,
    stockMinimoMilesimas: null,
    activo: true,
  },
  'productos:eliminar': { id: 1 },
  'productos:restaurar': { id: 1 },
  'stock:movimientos': { productoId: 1 },
  'stock:ingresar': { productoId: 1, cantidadMilesimas: 1000, nota: '' },
  'stock:ajustar': { modo: 'CONTEO', productoId: 1, stockRealMilesimas: 0, nota: '' },
  'stock:corregir': { movimientoId: 1, cantidadCorrectaMilesimas: 0, motivo: 'Cargado de más' },
  'caja:estado': undefined,
  'caja:abrir': { montoInicialCentavos: 0, nota: '' },
  'caja:registrar': { tipo: 'INGRESO', importeCentavos: 100, descripcion: 'Cambio' },
  'caja:cerrar': { contadoCentavos: 0, nota: '' },
  'caja:movimientos': { sesionId: 1 },
  'caja:historial': {},
  'caja:movimientosDelDia': undefined,
  'ventas:registrar': {
    claveIdempotencia: 'prueba-permisos-1',
    items: [{ productoId: 1, cantidadMilesimas: 1000 }],
    metodoPago: 'EFECTIVO',
    pagaConCentavos: null,
    totalEsperadoCentavos: 100,
  },
  'ventas:listar': {},
  'ventas:obtener': { id: 1 },
  'ventas:resumenDelDia': undefined,
  'registro:delDia': undefined,
  'devoluciones:registrar': {
    tipo: 'CANCELACION',
    claveIdempotencia: 'prueba-permisos-dev',
    ventaId: 1,
    motivo: 'Error de cobro',
    reintegroEntregado: true,
  },
  'devoluciones:marcarEntregado': { devolucionId: 1 },
  'devoluciones:listar': {},
  'reportes:periodo': { desde: '2026-12-01', hasta: '2026-12-15' },
  'respaldos:estado': undefined,
  'respaldos:configurar': { contrasena: 'copias-seguras-2026' },
  'respaldos:elegirCarpeta': undefined,
  'respaldos:ajustar': { automatico: false },
  'respaldos:crear': undefined,
  'respaldos:cambiarContrasena': { credencial: 'copias-seguras-2026', nueva: 'otra-clave-copias' },
  'respaldos:nuevaClave': { contrasena: 'copias-seguras-2026' },
  'respaldos:elegirArchivo': undefined,
  'respaldos:restaurar': { credencial: 'copias-seguras-2026' },
  'sistema:disco': undefined,
  'licencia:estado': undefined,
  'licencia:activar': { clave: 'KQ-AAAAA-AAAAA-AAAAA-AAAAA' },
  'licencia:probar': { email: 'empleado@kiosco.com' },
  'licencia:revisar': undefined,
  'actualizaciones:estado': undefined,
  'actualizaciones:buscar': undefined,
  'actualizaciones:descargar': undefined,
  'actualizaciones:instalar': undefined,
  'medicion:estado': undefined,
  'medicion:registrar': { operacion: 'busqueda', ms: 12 },
  'medicion:cargarProductos': { cantidad: 10 },
  'medicion:simularJornada': { ventas: 5 },
  'medicion:abrirCarpeta': undefined,
};

let carpeta: ReturnType<typeof carpetaTemporal>;
let db: Base;
let sesion: Sesion;
let reloj: number;
let procesar: ReturnType<typeof crearProcesador>;
let rutaBase: string;

async function llamar(canal: string, entrada?: unknown): Promise<Resultado<unknown>> {
  return procesar(canal, ORIGEN, entrada);
}

async function datos<T>(canal: string, entrada?: unknown): Promise<T> {
  const resultado = await llamar(canal, entrada);
  if (!resultado.ok) throw new Error(`${canal}: ${resultado.error.codigo} ${resultado.error.mensaje}`);
  return resultado.datos as T;
}

async function configurar(): Promise<string> {
  const { codigoRecuperacion } = await datos<{ codigoRecuperacion: string }>('comercio:configurar', CONFIGURACION);
  return codigoRecuperacion;
}

beforeEach(async () => {
  carpeta = carpetaTemporal();
  rutaBase = path.join(carpeta.ruta, 'kiosquito.db');
  db = abrirBase(rutaBase);
  await migrar(db, MIGRACIONES);
  sesion = new Sesion();
  reloj = Date.parse('2026-12-14T12:00:00Z');
  const sistema = new ServicioSistema(db, { ...ENTORNO_PRUEBA, rutaBase });
  procesar = crearProcesador({
    manejadores: crearManejadores(db, sistema, sesion, { ahora: () => reloj }),
    rolActual: () => sesion.rol(),
    remitenteValido: (r) => r.id === ORIGEN.id,
    registrarError: () => undefined,
  });
});

afterEach(() => {
  db.close();
  carpeta.borrar();
});

describe('configuración inicial', () => {
  it('empieza sin configurar y sin sesión', async () => {
    expect(await datos('comercio:estado')).toEqual({ configurado: false });
    expect(await datos('acceso:perfil')).toEqual({ configurado: false, rol: null, nombre: null, comercio: null });
    expect(await llamar('comercio:obtener')).toMatchObject({ ok: false, error: { codigo: 'SIN_SESION' } });
    expect(await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'x' })).toMatchObject({
      ok: false,
      error: { codigo: 'NO_CONFIGURADO' },
    });
  });

  it('valida los datos obligatorios, el CUIT y el largo de las contraseñas', async () => {
    const casos = [
      { ...CONFIGURACION, comercio: { ...CONFIGURACION.comercio, nombre: '   ' } },
      { ...CONFIGURACION, comercio: { ...CONFIGURACION.comercio, propietario: '' } },
      { ...CONFIGURACION, comercio: { ...CONFIGURACION.comercio, cuit: '20-12345678-5' } },
      { ...CONFIGURACION, contrasenaPropietario: 'corta' },
      { ...CONFIGURACION, contrasenaEmpleado: '123' },
      { ...CONFIGURACION, contrasenaEmpleado: CONTRASENA_PROPIETARIO },
      { ...CONFIGURACION, rol: 'OWNER', extra: true, comercio: { ...CONFIGURACION.comercio, nombre: 'x'.repeat(101) } },
    ];
    for (const caso of casos) {
      expect(await llamar('comercio:configurar', caso)).toMatchObject({ ok: false, error: { codigo: 'ENTRADA_INVALIDA' } });
    }
    expect(await datos('comercio:estado')).toEqual({ configurado: false });
  });

  it('crea el comercio y los dos usuarios, inicia como propietario y entrega un código de recuperación', async () => {
    const codigo = await configurar();
    expect(codigo).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
    expect(await datos('acceso:perfil')).toEqual({
      configurado: true,
      rol: 'OWNER',
      nombre: 'María López',
      comercio: 'Kiosco El Sol',
    });
    // El CUIT se guarda solo con dígitos; los opcionales vacíos, como null.
    expect(await datos('comercio:obtener')).toMatchObject({ cuit: '20123456786' });
  });

  it('guarda los campos opcionales vacíos como null', async () => {
    await datos('comercio:configurar', {
      ...CONFIGURACION,
      comercio: { nombre: 'Almacén', propietario: 'Juan', cuit: '', direccion: ' ', telefono: '' },
    });
    expect(await datos('comercio:obtener')).toEqual({
      nombre: 'Almacén',
      propietario: 'Juan',
      cuit: null,
      direccion: null,
      telefono: null,
    });
  });

  it('solo se puede configurar una vez, aunque lleguen dos pedidos a la vez', async () => {
    const resultados = await Promise.all([llamar('comercio:configurar', CONFIGURACION), llamar('comercio:configurar', CONFIGURACION)]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.find((r) => !r.ok)).toMatchObject({ error: { codigo: 'YA_CONFIGURADO' } });
    await datos('acceso:cerrarSesion');
    expect(await llamar('comercio:configurar', CONFIGURACION)).toMatchObject({ ok: false, error: { codigo: 'YA_CONFIGURADO' } });
  });

  it('nunca guarda contraseñas ni el código en texto legible', async () => {
    const codigo = await configurar();
    db.pragma('wal_checkpoint(TRUNCATE)');
    const contenido = fs.readFileSync(rutaBase).toString('latin1');
    for (const secreto of [CONTRASENA_PROPIETARIO, CONTRASENA_EMPLEADO, codigo, normalizarCodigo(codigo)]) {
      expect(contenido.includes(secreto)).toBe(false);
    }
    const filas = db.prepare('SELECT hash_contrasena, hash_recuperacion FROM usuarios').all() as {
      hash_contrasena: string;
      hash_recuperacion: string | null;
    }[];
    for (const fila of filas) expect(fila.hash_contrasena).toMatch(/^scrypt\$15\$8\$1\$/);
  });
});

describe('ingreso por rol', () => {
  beforeEach(async () => {
    await configurar();
    await datos('acceso:cerrarSesion');
  });

  it('el empleado entra con su contraseña y queda identificado como Empleado', async () => {
    expect(await llamar('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: 'incorrecta' })).toMatchObject({
      ok: false,
      error: { codigo: 'CREDENCIALES_INVALIDAS' },
    });
    expect(sesion.rol()).toBeNull();
    expect(await datos('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: CONTRASENA_EMPLEADO })).toMatchObject({
      rol: 'EMPLOYEE',
      nombre: 'Empleado',
    });
  });

  it('la contraseña de un rol no sirve para el otro', async () => {
    expect(await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: CONTRASENA_EMPLEADO })).toMatchObject({
      ok: false,
      error: { codigo: 'CREDENCIALES_INVALIDAS' },
    });
  });

  it('cerrar sesión quita el acceso a todo lo que no es público', async () => {
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: CONTRASENA_PROPIETARIO });
    await datos('acceso:cerrarSesion');
    expect(await llamar('comercio:obtener')).toMatchObject({ ok: false, error: { codigo: 'SIN_SESION' } });
    expect(await llamar('acceso:cerrarSesion')).toMatchObject({ ok: false, error: { codigo: 'SIN_SESION' } });
  });

  it('tras 5 fallos pide esperar, incluso con la contraseña correcta, y luego vuelve a permitir', async () => {
    for (let i = 0; i < 5; i++) {
      expect(await llamar('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: `mal-${i}` })).toMatchObject({
        error: { codigo: 'CREDENCIALES_INVALIDAS' },
      });
    }
    expect(await llamar('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: CONTRASENA_EMPLEADO })).toMatchObject({
      ok: false,
      error: { codigo: 'DEMASIADOS_INTENTOS' },
    });
    // El bloqueo de un rol no afecta al otro.
    expect((await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: CONTRASENA_PROPIETARIO })).ok).toBe(true);
    await datos('acceso:cerrarSesion');

    reloj += 30_000;
    expect((await llamar('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: CONTRASENA_EMPLEADO })).ok).toBe(true);
  });
});

describe('permisos: un EMPLOYEE no ejecuta operaciones de OWNER llamando al IPC directamente', () => {
  const soloPropietario = CANALES.filter((canal) => {
    const contrato: Contrato = CONTRATOS[canal];
    return contrato.acceso !== 'publico' && !contrato.acceso.includes('EMPLOYEE');
  });

  beforeEach(async () => {
    await configurar();
    await datos('acceso:cerrarSesion');
    await datos('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: CONTRASENA_EMPLEADO });
  });

  it('hay canales exclusivos del propietario para probar', () => {
    expect(soloPropietario).toEqual(
      expect.arrayContaining([
        'comercio:obtener',
        'comercio:actualizar',
        'acceso:cambiarContrasena',
        'acceso:nuevoCodigo',
        'productos:crear',
        'productos:actualizar',
        'productos:eliminar',
        'stock:ajustar',
        'stock:corregir',
        'caja:historial',
        'devoluciones:listar',
        'reportes:periodo',
        'respaldos:estado',
        'respaldos:configurar',
        'respaldos:elegirCarpeta',
        'respaldos:ajustar',
        'respaldos:crear',
        'respaldos:cambiarContrasena',
        'respaldos:nuevaClave',
        'licencia:revisar',
        'actualizaciones:estado',
        'actualizaciones:buscar',
        'actualizaciones:descargar',
        'actualizaciones:instalar',
        'medicion:cargarProductos',
        'medicion:simularJornada',
        'medicion:abrirCarpeta',
      ]),
    );
    // Lo que la matriz de permisos aprobada le da al empleado sigue abierto.
    for (const canal of [
      'productos:listar',
      'categorias:listar',
      'stock:movimientos',
      'stock:ingresar',
      'caja:estado',
      'caja:abrir',
      'caja:registrar',
      'caja:cerrar',
      'caja:movimientos',
      'ventas:registrar',
      'ventas:listar',
      'ventas:obtener',
      'ventas:resumenDelDia',
      'registro:delDia',
      'devoluciones:registrar',
      'devoluciones:marcarEntregado',
      'sistema:disco',
    ] as const) {
      expect(soloPropietario).not.toContain(canal);
    }
  });

  it.each(soloPropietario)('%s responde NO_AUTORIZADO con una entrada válida', async (canal) => {
    expect(await llamar(canal, ENTRADAS_VALIDAS[canal])).toMatchObject({ ok: false, error: { codigo: 'NO_AUTORIZADO' } });
  });

  // Restaurar es público por el asistente inicial, pero con el comercio configurado solo lo hace el propietario.
  it.each(['respaldos:elegirArchivo', 'respaldos:restaurar', 'licencia:activar', 'licencia:probar'] as const)('%s responde NO_AUTORIZADO al empleado', async (canal) => {
    expect(await llamar(canal, ENTRADAS_VALIDAS[canal])).toMatchObject({ ok: false, error: { codigo: 'NO_AUTORIZADO' } });
    await datos('acceso:cerrarSesion');
    expect(await llamar(canal, ENTRADAS_VALIDAS[canal])).toMatchObject({ ok: false, error: { codigo: 'NO_AUTORIZADO' } });
  });

  it('los intentos rechazados no cambian ningún dato', async () => {
    for (const canal of soloPropietario) await llamar(canal, ENTRADAS_VALIDAS[canal]);
    await datos('acceso:cerrarSesion');
    // La contraseña del empleado sigue siendo la original y los datos del comercio no cambiaron.
    expect((await llamar('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: '9999' })).ok).toBe(false);
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: CONTRASENA_PROPIETARIO });
    expect(await datos('comercio:obtener')).toMatchObject({ nombre: 'Kiosco El Sol' });
  });

  it('el empleado no puede reconfigurar el equipo ni cambiar su rol desde la ventana', async () => {
    expect(await llamar('comercio:configurar', CONFIGURACION)).toMatchObject({ ok: false, error: { codigo: 'YA_CONFIGURADO' } });
    // El rol no viaja en ningún mensaje: un campo extra no altera la sesión.
    await llamar('acceso:perfil', { rol: 'OWNER' });
    expect(sesion.rol()).toBe('EMPLOYEE');
  });
});

describe('administración del propietario', () => {
  beforeEach(async () => {
    await configurar();
  });

  it('edita los datos del comercio y valida el CUIT', async () => {
    const nuevos = { ...CONFIGURACION.comercio, nombre: 'Kiosco El Sol 2', cuit: '33693450239', telefono: '' };
    expect(await datos('comercio:actualizar', nuevos)).toMatchObject({ nombre: 'Kiosco El Sol 2', telefono: null });
    expect(await datos('acceso:perfil')).toMatchObject({ comercio: 'Kiosco El Sol 2' });
    expect(await llamar('comercio:actualizar', { ...nuevos, cuit: '123' })).toMatchObject({
      ok: false,
      error: { codigo: 'ENTRADA_INVALIDA' },
    });
  });

  it('cambia su contraseña solo si confirma la actual', async () => {
    expect(
      await llamar('acceso:cambiarContrasena', { rol: 'OWNER', actual: 'equivocada', nueva: 'nueva-clave-1' }),
    ).toMatchObject({ ok: false, error: { codigo: 'CREDENCIALES_INVALIDAS' } });
    await datos('acceso:cambiarContrasena', { rol: 'OWNER', actual: CONTRASENA_PROPIETARIO, nueva: 'nueva-clave-1' });
    await datos('acceso:cerrarSesion');
    expect((await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: CONTRASENA_PROPIETARIO })).ok).toBe(false);
    expect((await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'nueva-clave-1' })).ok).toBe(true);
  });

  it('no acepta que las dos contraseñas queden iguales', async () => {
    expect(await llamar('acceso:cambiarContrasena', { rol: 'EMPLOYEE', nueva: CONTRASENA_PROPIETARIO })).toMatchObject({
      ok: false,
      error: { codigo: 'CONTRASENA_REPETIDA' },
    });
    expect(
      await llamar('acceso:cambiarContrasena', { rol: 'OWNER', actual: CONTRASENA_PROPIETARIO, nueva: CONTRASENA_EMPLEADO }),
    ).toMatchObject({ ok: false, error: { codigo: 'CONTRASENA_REPETIDA' } });
  });

  it('fija la contraseña del empleado', async () => {
    await datos('acceso:cambiarContrasena', { rol: 'EMPLOYEE', nueva: '5678' });
    await datos('acceso:cerrarSesion');
    expect((await llamar('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: CONTRASENA_EMPLEADO })).ok).toBe(false);
    expect((await llamar('acceso:iniciarSesion', { rol: 'EMPLOYEE', contrasena: '5678' })).ok).toBe(true);
  });
});

describe('recuperación del propietario', () => {
  let codigo: string;

  beforeEach(async () => {
    codigo = await configurar();
    await datos('acceso:cerrarSesion');
  });

  it('con el código (escrito como sea) fija una contraseña nueva y entrega otro código', async () => {
    const escrito = codigo.toLowerCase().replace(/-/g, ' ');
    const { codigoRecuperacion } = await datos<{ codigoRecuperacion: string }>('acceso:recuperar', {
      codigo: escrito,
      nueva: 'recuperada-123',
    });
    expect(codigoRecuperacion).not.toBe(codigo);
    expect(sesion.rol()).toBe('OWNER');

    await datos('acceso:cerrarSesion');
    expect((await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: 'recuperada-123' })).ok).toBe(true);
    // El código usado ya no sirve.
    expect(await llamar('acceso:recuperar', { codigo, nueva: 'otra-clave-99' })).toMatchObject({
      ok: false,
      error: { codigo: 'CODIGO_INVALIDO' },
    });
  });

  it('el propietario puede reemplazar el código; el anterior deja de servir', async () => {
    await datos('acceso:iniciarSesion', { rol: 'OWNER', contrasena: CONTRASENA_PROPIETARIO });
    expect(await llamar('acceso:nuevoCodigo', { contrasena: 'equivocada' })).toMatchObject({
      ok: false,
      error: { codigo: 'CREDENCIALES_INVALIDAS' },
    });
    const { codigoRecuperacion } = await datos<{ codigoRecuperacion: string }>('acceso:nuevoCodigo', {
      contrasena: CONTRASENA_PROPIETARIO,
    });
    await datos('acceso:cerrarSesion');
    expect(await llamar('acceso:recuperar', { codigo, nueva: 'otra-clave-99' })).toMatchObject({
      error: { codigo: 'CODIGO_INVALIDO' },
    });
    expect((await llamar('acceso:recuperar', { codigo: codigoRecuperacion, nueva: 'otra-clave-99' })).ok).toBe(true);
  });

  it('un código incorrecto no cambia nada y los intentos también se limitan', async () => {
    for (let i = 0; i < 5; i++) {
      expect(await llamar('acceso:recuperar', { codigo: 'AAAA-AAAA-AAAA-AAAA-AAAA', nueva: 'intento-123' })).toMatchObject({
        error: { codigo: 'CODIGO_INVALIDO' },
      });
    }
    expect(await llamar('acceso:recuperar', { codigo, nueva: 'intento-123' })).toMatchObject({
      error: { codigo: 'DEMASIADOS_INTENTOS' },
    });
    expect(sesion.rol()).toBeNull();
    expect((await llamar('acceso:iniciarSesion', { rol: 'OWNER', contrasena: CONTRASENA_PROPIETARIO })).ok).toBe(true);
  });
});

describe('claves y validaciones', () => {
  it('verifica el hash correcto y rechaza formatos ajenos', async () => {
    const hash = await crearHash('secreto');
    expect(await verificarHash('secreto', hash)).toBe(true);
    expect(await verificarHash('Secreto', hash)).toBe(false);
    for (const raro of ['', 'texto plano', 'scrypt$40$8$1$AAAA$AAAA', 'bcrypt$10$abc', hash.slice(0, -4)]) {
      expect(await verificarHash('secreto', raro)).toBe(false);
    }
  });

  it('dos hashes del mismo secreto son distintos (sal aleatoria)', async () => {
    expect(await crearHash('1234')).not.toBe(await crearHash('1234'));
  });

  it('normaliza el código como lo escribiría una persona', () => {
    expect(normalizarCodigo('ab0o-i1l2 ')).toBe('AB00111' + '2');
  });

  it('valida el dígito verificador del CUIT', () => {
    expect(esCuitValido('20-12345678-6')).toBe(true);
    expect(esCuitValido('33693450239')).toBe(true);
    expect(esCuitValido('27-34567890-0')).toBe(true);
    expect(esCuitValido('20-12345678-7')).toBe(false);
    expect(esCuitValido('2012345678')).toBe(false);
    expect(formatearCuit('20123456786')).toBe('20-12345678-6');
  });
});
