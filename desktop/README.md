# Kiosquito Escritorio

Aplicación de escritorio para Windows (Electron + React + SQLite), sin servidor y sin Internet para operar.
La versión web (`frontend/`, `backend/`) no se modifica desde esta carpeta.

## Dos instaladores, un mismo código

| Instalador | Electron | SQLite (better-sqlite3) | Windows |
| --- | --- | --- | --- |
| **moderno** | 45 (Node 24, Chromium 156) | 13.x | 10/11 x64 |
| **clásico** | 22 (Node 16.17, Chromium 108) | 9.6 | 7 SP1 / 8 / 8.1, 32 y 64 bits |

Todo el código se escribe para el entorno más viejo (Node 16.17, Chromium 108, SQLite 3.45):

- `npm run lint` rechaza APIs de Node que no existen en Node 16 (`fetch` global, `fs.statfs`, `structuredClone`…).
- `tsconfig` limita las APIs de JavaScript a ES2022.
- No se usan dependencias nativas escritas en Rust (sus binarios exigen Windows 10).
- Las versiones del instalador clásico están fijadas en `runtimes/clasico/package.json`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm ci` y luego `npm run preparar` | Instala dependencias sin ejecutar scripts de terceros (ver `.npmrc`) y descarga Electron. No se compila nada ni hace falta Visual Studio |
| `npm run dev` | Interfaz con recarga en caliente + Electron. Los datos de desarrollo van a `%APPDATA%\Kiosquito-dev` |
| `npm run verificar` | Tipos, lint, pruebas y compilación |
| `npm test` | Pruebas (Vitest corriendo con el Node de Electron) |
| `npm run build:demo` y `node scripts/e2e-humo.mjs --demo` | Compila con datos de demostración (con cartel visible) y recorre cada pantalla con datos, guardando capturas en `.tmp/pantallas-demo`. Nunca se usa para instaladores |
| `npm run test:clasico` | Prueba de humo con Electron 22 + better-sqlite3 9.6 |
| `node scripts/e2e-humo.mjs [--clasico]` | Abre la app real dos veces y verifica interfaz, IPC, base y cierre limpio (requiere `npm run build`) |
| `npm run empaquetar -- moderno` | Instalador para Windows 10/11 x64 |
| `npm run empaquetar -- clasico --arch x64` | Instalador para Windows 7/8 de 64 bits |
| `npm run empaquetar -- clasico --arch ia32` | Instalador para Windows 7/8 de 32 bits |

Los instaladores se generan en Windows (el CI lo hace en cada push a las ramas `kiosquito-desktop/**`). En Linux todo funciona salvo el último paso (NSIS), que requiere Wine.

## Estructura

```
src/
  shared/      contratos IPC (Zod), códigos de error — usados por interfaz y proceso principal
  preload/     expone window.kiosquito; nunca ipcRenderer
  main/
    index.ts   arranque: instancia única → base → protocolo → IPC → ventana
    ventana.ts ventana y políticas de seguridad
    ipc/       procesador común: remitente → rol → validación → servicio
    db/        conexión (WAL, synchronous=FULL), migrador, migraciones/*.sql
    platform/  rutas, registro, protocolo app://, diferencias Electron 22 / actual
    modules/   un módulo por funcionalidad (dominio, repositorio, servicio, canales)
  renderer/    interfaz React
    app/         rutas (HashRouter), sesión (asistente → ingreso → app), guardias de rol, layout y barra lateral
    features/    una carpeta por pantalla: acceso (asistente, ingreso, recuperación), venta, productos (stock),
                 historial (registro), panel, administracion, configuracion (Ajustes), diagnostico
    ui/          componentes y utilidades compartidas (formularios, paginación, búsqueda sin acentos, confirmaciones)
    api/         fuentes de datos de la interfaz (cada etapa conecta la suya con su servicio)
    styles/      tokens de diseño de Kiosquito Web, estilos globales y tipografía Inter local
tests/         pruebas Vitest y prueba de humo del runtime clásico
runtimes/      versiones fijadas del instalador clásico
scripts/       compilación, pruebas, empaquetado y fusibles de Electron
```

## Seguridad aplicada (etapa 0)

- Ventana con `contextIsolation`, `sandbox`, sin `nodeIntegration`, sin `webview`, sin DevTools en la app instalada.
- Interfaz servida desde `app://kiosquito` con política de contenido estricta (sin scripts en línea ni conexiones de red).
- Navegación, ventanas nuevas y permisos del navegador bloqueados.
- Cada mensaje IPC valida remitente (ventana y origen), rol de la sesión y entrada (Zod). Los errores internos nunca llegan a la interfaz.
- Fusibles de Electron: sin `RunAsNode`, sin `NODE_OPTIONS`, sin `--inspect`, solo carga código desde el paquete de la app.
- La app instalada se cierra si se la abre con depuración remota.
- Chromium no hace conexiones de fondo (actualización de componentes desactivada).

## Datos

- Base: `%APPDATA%\Kiosquito\data\kiosquito.db`, fuera de la carpeta de instalación. Desinstalar no la borra.
- Antes de migrar el esquema de una base con datos se guarda una copia en `data\respaldos-internos` (se conservan las 3 últimas).
- Si la sesión anterior no cerró bien (corte de luz), al iniciar se verifica la integridad. Si la base está dañada, la app avisa y no modifica nada.
- Registro de eventos: `%APPDATA%\Kiosquito\registros\kiosquito.log` (escritura en lote, rota al llegar a 1 MB).

## Interfaz (etapa 1)

- Identidad visual de Kiosquito Web: colores, componentes, íconos e Inter empaquetada (sin Internet).
- Pantallas: venta (la primera al abrir), stock, registro del día, panel de inicio, administración y diagnóstico (Ajustes).
- La pantalla de venta se carga con la app; las demás se cargan al abrirlas (menos lectura de disco al iniciar).
- Importes en centavos y cantidades en milésimas (`src/shared/dinero.ts`), iguales en la interfaz y en los servicios.
- Sin datos simulados: hasta que cada etapa conecte su servicio, las pantallas muestran su estado vacío.
- `npm run build:demo` compila con datos de demostración (con aviso visible) solo para revisar pantallas.

## Usuarios y sesión (etapa 2)

- Primer uso: asistente con los datos del comercio (nombre y propietario obligatorios; CUIT validado), las
  contraseñas de propietario (8+ caracteres) y empleado (4+, distinta de la del propietario) y el código de
  recuperación del propietario, que se muestra una sola vez y se puede imprimir.
- Ingreso eligiendo Empleado o Propietario. La sesión vive solo en memoria del proceso principal: al cerrar la
  app hay que volver a ingresar. Sin bloqueo por inactividad.
- Contraseñas y código guardados solo como hash scrypt (N=2^15, r=8, p=1). Tras 5 intentos fallidos, espera
  creciente (30 s a 15 min).
- Permisos en el proceso principal: cada canal declara qué roles lo usan y el procesador IPC lo exige antes de
  validar la entrada. El menú y las guardias de ruta de la interfaz son solo comodidad.
- Ajustes (propietario): datos del comercio, contraseñas de ambos usuarios y nuevo código de recuperación.
- Pruebas: `tests/acceso.test.ts` recorre cada canal exclusivo del propietario como EMPLOYEE (NO_AUTORIZADO, sin
  cambios en los datos); la prueba de punta a punta lo repite desde la ventana.

## Productos y stock (etapa 3)

- Alta (solo propietario) con código de barras o interno automático (`P-0001`), categoría, unidad o kilo, precio,
  stock inicial y mínimo. El stock inicial queda como primer ingreso.
- El stock solo cambia con movimientos: ingreso de mercadería (también el empleado), ajuste por conteo o por
  diferencia con motivo, y corrección de un ingreso o ajuste (se agrega la diferencia; el original no se toca).
- La base lo garantiza por sí misma (migración 0003): cada movimiento debe partir del stock actual, el stock no
  queda negativo, no se puede escribir el stock directamente y los movimientos no se modifican ni se borran.
- Baja controlada: sin movimientos se borra; con historial se da de baja (oculto, restaurable, código reservado).
- `tests/stock.test.ts` comprueba saldo = suma de movimientos después de cada una de 400 operaciones al azar,
  válidas e inválidas, con tres semillas distintas.

## Caja (etapa 4)

- Solo efectivo físico: tarjeta y transferencia no pasan por la caja.
- Apertura con el efectivo inicial (también desde la pantalla de venta, en un paso), ingresos y egresos con
  descripción, y cierre opcional con arqueo: se cuenta el efectivo y queda guardada la diferencia.
- Una caja puede quedar abierta varios días; el esperado es siempre monto inicial + movimientos de esa sesión.
- La base garantiza (migración 0004): una sola caja abierta, movimientos solo en la abierta, movimientos y
  sesiones cerradas inmutables, y esperado correcto al cerrar.
- El empleado abre, registra y cierra; el historial de cierres es solo del propietario.
- El Registro del día muestra las ventas y los ingresos y egresos de hoy.

## Ventas (etapa 5)

- Cobro sin mouse: el lector escribe el código y Enter (suma una unidad); `6*` antes del código suma seis;
  `+` y `−` con el buscador vacío cambian el último producto; los productos por kilo piden el peso en gramos;
  `F2` cobra; `1` efectivo, `2` transferencia, `3` tarjeta; `Enter` confirma; `Esc` vuelve. En efectivo, «paga con»
  es opcional y muestra el vuelto.
- Una transacción por venta: clave de idempotencia (un doble Enter no la duplica), caja abierta obligatoria,
  precio y stock releídos y total calculado en el proceso principal (si no coincide con el de la pantalla se
  rechaza), ítems con los datos del producto congelados, movimientos de stock y efectivo en la caja.
- La base impide borrar o modificar ventas e ítems y vender con la caja cerrada (migración 0005).
- Historial: el Registro y el Inicio abren el detalle de cada venta; Administración tiene el historial completo.
  El empleado ve solo las ventas de hoy.
- `tests/ventas.test.ts`: doble clic y diez clics simultáneos, stock insuficiente sin efectos, corte simulado
  después de cada paso y un proceso matado con la transacción a medio escribir.

## Cancelaciones y devoluciones (etapa 6)

- Desde el detalle de la venta (Registro, Inicio o Administración). El propietario, en cualquier venta; el
  empleado, solo en ventas de la caja abierta (matriz de permisos modificada el 15/12/2026). Lo que devuelve el
  empleado se ve aparte en Administración y en el cierre de caja.
- Cancelación: anula la venta entera, todo vuelve al stock y se reintegra el total. Devolución: por producto,
  parcial o completa, eligiendo si la mercadería vuelve al stock (no, por ejemplo, si vino vencida o rota).
- El reintegro es por el medio de pago original: en efectivo sale de la caja abierta; en tarjeta o transferencia
  queda como entregado o pendiente hasta marcarlo.
- La venta pasa a cancelada, devolución parcial o devolución completa. El total vendido del día es neto de lo
  reintegrado ese día, y el Registro muestra cancelaciones y devoluciones.
- La base garantiza (migración 0006) que nunca se devuelve más de lo vendido ni se reintegra más que el subtotal
  de cada ítem, y que devoluciones e ítems no se modifican. La última parte devuelta reintegra exactamente lo que
  falta del subtotal, así la suma es exacta aunque haya redondeos.

## Panel y estadísticas (etapa 7)

- Administración (propietario): período Hoy, Ayer, Últimos 7 días, Este mes o Mes anterior, con vendido neto,
  cantidad de ventas y canceladas, ticket promedio, productos a reponer, totales por medio de pago, caja
  (cierres, faltantes, sobrantes y lo devuelto por el empleado), los diez más vendidos y ventas por día.
  Tablas y cifras; los gráficos son de Premium.
- Criterio único: la venta cuenta el día en que se hizo y la devolución el día en que se registró, así el
  dinero de un período ya cerrado no cambia. `tests/reportes.test.ts` comprueba neto = bruto − devuelto en
  total, por medio de pago y por día.
- Inicio muestra accesos según el rol; ninguna pantalla muestra cifras fijas.

## Copias de seguridad y restauración (etapa 8)

- Ajustes › Copias de seguridad (propietario): contraseña de las copias (10 caracteres o más) y una clave de
  recuperación de 28 caracteres que se muestra una sola vez para imprimir. Ninguna de las dos se guarda.
- Cifrado (`src/main/modules/respaldos/`): cada copia es un archivo `.kqb` cifrado con AES-256-GCM por bloques
  de 1 MiB. La clave de cada copia sale de un intercambio X25519 con la clave pública del comercio; la privada
  solo existe envuelta con la contraseña (scrypt, 64 MiB) y con la clave de recuperación (HKDF). La PC puede
  crear copias sin pedir nada, pero no abrirlas. Copia truncada, reordenada o alterada: no abre.
- Instantánea en memoria (`db.serialize()`): nunca hay un archivo sin cifrar. Se escribe `.part`, se fuerza al
  disco, se relee y descifra entera, y recién entonces se renombra.
- Destino: la carpeta que elija el propietario (pendrive, disco externo). Sin carpeta, quedan en
  `%APPDATA%\Kiosquito\copias`. Con la carpeta desconectada o llena, la copia queda en `copias\pendientes` y se
  pasa sola (comprobando el hash) cuando vuelve a aparecer.
- Automáticas: una por día y al cerrar la caja; se conservan las últimas 7 por carpeta (las reemplazadas quedan
  en el historial como «Reemplazada»). Las manuales no se borran nunca.
- Restaurar (propietario, o desde el asistente en una instalación nueva): se elige el `.kqb`, se escribe la
  contraseña o la clave, se guarda antes una copia de los datos actuales, se descifra a la carpeta de datos, se
  comprueba (`integrity_check`, versión, identificador de Kiosquito) y la app se reinicia. Al iniciar, la base
  actual pasa a `kiosquito.db.prev` con su `-wal` y la copia ocupa su lugar; si no abre, vuelve la anterior.
- Disco: aviso con menos de 1 GB libre (o del doble de la base); con menos de 100 MB no se registran
  operaciones nuevas (las consultas y las copias siguen). En el clásico, el espacio se consulta a Windows con
  PowerShell porque Node 16 no tiene `fs.statfs`.
- Medición (`node scripts/medir-respaldo.mjs 3 300`, base de 3 años con 300 ventas por día, en el contenedor de
  desarrollo): ver el estado de la etapa 8 en el documento del plan.

## Licencias (etapa 9)

- Primera apertura: activar con la clave de licencia o pedir la prueba gratis de 7 días (email
  obligatorio). Las dos necesitan Internet una sola vez. Después funciona sin conexión.
- La licencia es un documento firmado por el servidor (`../licencias`) con la huella de la PC (placa,
  procesador y disco, como SHA-256; misma PC si coinciden 2 de 3). Se verifica sin Internet en cada
  inicio con las claves públicas incluidas al compilar. Se guarda en `licencia.json`, **fuera de la
  base**: una copia de seguridad no la lleva, así que restaurar en otra PC pide activar.
- Prueba: el vencimiento lo fija el servidor y atrasar el reloj no suma días (se usa la fecha más alta
  vista o la del servidor).
- Revisión con el servidor 2 minutos después de abrir y cada 6 horas, solo si hay Internet; nunca
  bloquea. Ajustes › Licencia tiene «Revisar ahora».
- Sin licencia vigente (prueba vencida, baja, archivo de otra PC): **modo consulta**. Se ven los datos
  y se pueden hacer y restaurar copias, pero no se registran operaciones nuevas
  (`ServicioLicencia.bloqueo`, aplicado por el procesador IPC).
- Compilación: `KIOSQUITO_URL_LICENCIAS` y `KIOSQUITO_CLAVE_PUBLICA_LICENCIAS` (las genera
  `npm run claves` en `licencias/`). Sin ellas, el instalador no puede activar. Sin empaquetar
  (desarrollo y pruebas) se confía además en la clave de desarrollo de `tests/fijas`, y se pueden usar
  `KIOSQUITO_URL_LICENCIAS` y `KIOSQUITO_HUELLA` al ejecutar.

## Actualizaciones e instalador (etapa 10)

- **Nunca se instala nada sin el propietario.** La app solo busca (3 minutos después de abrir y cada
  6 horas, si hay Internet). En Ajustes › Actualizaciones el propietario ve las novedades, descarga e
  instala; Inicio le avisa si hay una versión nueva.
- **Firma propia, además de HTTPS.** Cada versión publica un manifiesto por instalador
  (`moderno-x64.json`, `clasico-x64.json`, `clasico-ia32.json`) firmado con Ed25519 con una clave de
  actualizaciones **distinta** de la de licencias. La app rechaza un manifiesto sin firma válida, de
  otra variante o alterado; descarga a `.part`, comprueba tamaño y SHA-512, y lo vuelve a comprobar
  justo antes de ejecutarlo.
- **Instalar:** primero una copia de los datos (cifrada si hay copias configuradas; si no, interna). Si
  la copia falla, no se instala. Después se lanza el instalador en silencio (`/S --updated --force-run`),
  Kiosquito se cierra y el instalador lo vuelve a abrir. El inicio siguiente informa si se actualizó o
  si la instalación no terminó (sigue la versión anterior, con todos los datos).
- **Vuelta atrás:** se conservan el instalador de la versión actual y el de la anterior
  (`actualizaciones/`, fuera de la base). Si la versión nueva no puede preparar los datos (las
  migraciones se revierten solas y antes queda una copia), al abrir ofrece volver a la anterior sin
  Internet. La primera actualización desde una instalación manual no tiene instalador anterior.
- **Publicar:** `node scripts/claves-actualizaciones.mjs` (una vez; la privada es secreta), después
  `npm run empaquetar` de las tres variantes y
  `KIOSQUITO_CLAVE_PRIVADA_ACTUALIZACIONES=… node scripts/publicar-actualizacion.mjs --notas "…"`. El
  contenido de `publicacion/` se sube a `CARPETA_ACTUALIZACIONES` del servidor de licencias, que lo sirve
  en `/actualizaciones`.
- **Instalador:** NSIS por usuario (sin permisos de administrador), con nombres estables
  `Kiosquito-<versión>-<variante>-<arch>.exe`. **Desinstalar no borra los datos** (`%APPDATA%\Kiosquito`:
  base, copias, licencia). La CI de Windows instala cada variante, la abre, instala encima como una
  actualización y desinstala, comprobando que los datos quedan (`scripts/probar-instalador.ps1`).
- **Firma de código (Authenticode):** si el repositorio tiene los secretos `CSC_LINK` y
  `CSC_KEY_PASSWORD` (certificado de firma de código), los instaladores salen firmados. Sin certificado,
  Windows SmartScreen muestra una advertencia al instalar; las actualizaciones igual están protegidas por
  la firma Ed25519 del manifiesto.
- Compilación: `KIOSQUITO_URL_ACTUALIZACIONES` (opcional) y `KIOSQUITO_CLAVE_PUBLICA_ACTUALIZACIONES`.
  Sin empaquetar se confía además en la clave de desarrollo de `tests/fijas`.

## Medición y pruebas de resistencia (etapa 11)

- **Compilación de medición** (`KIOSQUITO_MEDICION=1 npm run build` / `npm run empaquetar`, o en la CI
  «Run workflow» con *medicion* marcado): funciona **30 días** desde la compilación sin licencia, con un
  aviso rojo «no distribuir»; el instalador se llama `…-MEDICION-no-distribuir.exe` y el artefacto de la
  CI se borra a los 7 días. No es para vender: es para medir en el equipo de referencia.
- **Qué anota:** tiempo de inicio (`medicion-inicio.csv`), memoria por proceso y memoria libre de la PC
  cada 5 minutos (`medicion-memoria.csv`) y tiempos de cada operación (`medicion-tiempos.csv`: promedio,
  95 % y máximo; incluye la búsqueda en Ventas medida hasta que se ve en pantalla). Todo en
  `%APPDATA%\Kiosquito\registros`. Ajustes › Medición muestra las cifras y permite cargar 10.000
  productos de prueba, simular una jornada de 300 ventas y abrir la carpeta.
- **Uso continuo:** `xvfb-run -a node scripts/uso-continuo.mjs --minutos 30 [--productos 10000] [--clasico]`
  maneja la interfaz real como un mostrador (escanea, cobra con F2 + Enter, recorre pantallas, cancela
  y hace copias) y anota memoria y tiempos por minuto en `.tmp/uso-continuo.csv`.
- **Cortes de luz:** `xvfb-run -a node scripts/cortes-de-luz.mjs --cortes 20` mata la app entera
  (SIGKILL) mientras vende, copia al pendrive o carga 5000 productos, y después de cada corte revisa la
  base desde otro proceso: integridad, ninguna venta confirmada perdida, nada a medias (totales, ítems,
  cadena de stock, números sin huecos), carga masiva entera o nada, sin copias a medias en el pendrive.
- **Disco lleno de verdad (Linux):** `xvfb-run -a node scripts/disco-lleno.mjs --carpeta /tmp/lleno`
  con un tmpfs de 300 MB montado ahí: lo llena mientras se vende, comprueba el rechazo con
  `DISCO_LLENO`, el aviso, que abre y deja consultar con el disco lleno y que al liberar espacio se
  vuelve a vender sin reiniciar.
- Las tres usan la compilación de medición (no piden licencia) y `scripts/app-prueba.mjs`.
- **Lo que encontraron y se corrigió:**
  - Con 10.000 productos la pantalla de Ventas dibujaba todas las tarjetas: más de 1,2 GB en la ventana
    y búsquedas de 150 ms. Ahora se dibujan de a 60 (`useDeAPoco`): unos 300 MB estables en 25 minutos
    de uso y búsquedas de 20 ms.
  - Al abrir el cobro con F2 el foco quedaba en el buscador y Enter no cobraba (`autoFocus` no se
    aplica a un `div`). Ahora el panel toma el foco; la prueba de humo lo comprueba.
  - Con el disco lleno Kiosquito **no abría** (la marca de inicio no se podía escribir). Ahora abre en
    modo consulta, y el estado de la licencia se puede leer sin espacio.
  - Después de liberar espacio seguía rechazando hasta el control siguiente. Ahora, con el disco en
    «crítico», se vuelve a medir antes de rechazar (como mucho cada 3 s).
- **En la máquina virtual de referencia** (Windows 7 Starter SP1 de 32 bits, que usa 2 GB de RAM,
  1366×768, instalador clásico ia32):
  - PowerShell y wmic se quedaban esperando a que se cerrara su entrada estándar: la huella de la PC
    salía vacía a los 30 s y el espacio en disco no se podía medir (15 s y sin dato). Ahora la entrada
    se cierra al lanzarlos (`platform/consola.ts`), el disco se consulta primero con wmic y la CI lo
    prueba en Windows de verdad (`scripts/probar-plataforma.mjs`).
  - Con un aviso arriba (licencia, demo), las páginas de alto completo medían 100vh y se pasaban: en
    1366×768 el botón Cobrar quedaba cortado. Ahora ocupan lo que queda (`.pagina-completa`) y la
    prueba de humo lo comprueba.
  - En Electron 22 el pie de la tarjeta de producto no se estiraba dentro del botón y el «+» tapaba
    el precio.
  - El instalador no tenía ícono: ahora lleva `recursos/kiosquito.ico`.

## Pendiente de la etapa 0

- Medición en el equipo de referencia (Windows 7, 4 GB, disco mecánico): memoria, tiempo de inicio y prueba de los instaladores clásicos de 32 y 64 bits. La pantalla de diagnóstico muestra los datos a anotar.
- Ícono de la aplicación y firma digital del instalador.
