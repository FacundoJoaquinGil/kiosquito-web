# Servidor de licencias de Kiosquito

Activa licencias, da la prueba gratis de 7 días y recibe las revisiones de la app de escritorio.
Incluye un panel de administración web en `/admin`. Está aparte del backend de la versión web, que
no se modifica; usa el mismo stack (Node, Express, PostgreSQL, zod, jose) sin Prisma, con migraciones
SQL propias como la app de escritorio.

## Reglas (decididas el 15/12/2026)

- **Una licencia, una PC, para siempre.** La licencia se ata a la huella de la PC (placa madre,
  procesador y disco principal, como SHA-256 calculado en la PC). Es la misma PC si coinciden 2 de 3:
  reinstalar Windows o cambiar el disco no exige otra licencia. No hay transferencias ni códigos de
  recuperación. La base no deja cambiar ni borrar una activación.
- **Licencia adicional:** si el email ya tenía una licencia, la nueva se registra como `ADICIONAL`
  (corresponde el descuento), también cuando se compra porque se rompió la PC.
- **Prueba de 7 días por PC**, pedida desde la app con email. La misma PC no puede volver a pedirla
  aunque reinstale o use otro email; si la pide mientras está vigente, recibe la misma prueba. La web
  no reparte claves de prueba.
- **Extensión:** solo desde el panel, 7 días más, una vez por PC.
- **Revisión:** la app la intenta cuando hay Internet. Si la licencia fue dada de baja (contracargo,
  reembolso, clave filtrada) devuelve una baja firmada y la app pasa a modo consulta.
- Nada se borra: licencias, activaciones, pruebas y el registro de eventos son permanentes.

## Documentos firmados

Licencias, pruebas y bajas son `KQ1.<payload base64url>.<firma Ed25519 base64url>`
(`src/firmas.ts`). La app trae solo la clave pública y verifica sin Internet. **La clave privada
vive solo en el servidor**: quien la tenga puede fabricar licencias válidas.

## Puesta en marcha

```bash
npm ci
npm run claves              # genera CLAVE_PRIVADA, SECRETO_PANEL, TOKEN_EMISION y la clave pública
cp .env.example .env        # completar DATABASE_URL y lo que generó el paso anterior
npm run migrar
npm run admin -- crear joaquin   # usuario del panel (pide la contraseña)
npm run build && npm start
```

- Va detrás de un proxy con HTTPS (Caddy, Nginx o el del proveedor) con `TRUST_PROXY=1`.
- La línea `KIOSQUITO_CLAVE_PUBLICA_LICENCIAS=…` y la dirección pública del servidor
  (`KIOSQUITO_URL_LICENCIAS=https://…`) se cargan como **variables** del repositorio en GitHub
  (Settings › Secrets and variables › Actions › Variables) para que los instaladores las incluyan.
- Hacé copias de la base: si se pierde, las PCs ya activadas siguen funcionando, pero se pierde el
  registro de quién compró qué y qué PCs usaron la prueba.
- Si el servidor se cae, los kioscos activados siguen vendiendo; solo no se puede activar ni empezar
  pruebas mientras tanto.

## Actualizaciones de la app

Con `CARPETA_ACTUALIZACIONES`, el servidor sirve esa carpeta en `/actualizaciones`: ahí se sube lo que
genera `desktop/scripts/publicar-actualizacion.mjs` (instaladores y manifiestos firmados). La seguridad
no depende de este servidor: la app solo acepta manifiestos firmados con la clave de actualizaciones,
que no vive acá.

## API

| Ruta | Quién | Qué |
|---|---|---|
| `POST /api/v1/activar` | app | clave + huella → licencia firmada |
| `POST /api/v1/prueba` | app | email + huella → prueba firmada (una por PC) |
| `POST /api/v1/revisar` | app | documento + huella → documento al día o baja |
| `POST /api/v1/emitir` | tienda (futura) | con `Authorization: Bearer TOKEN_EMISION` |
| `/admin` | administrador | panel: emitir, buscar, dar de baja, extender pruebas, registro |

Límites: 30 pedidos cada 10 minutos por IP en la API pública; 5 ingresos fallidos al panel cada 15
minutos por IP y usuario.

## Pruebas

`npm test` levanta un PostgreSQL temporal (`scripts/postgres-temporal.mjs`, necesita `initdb`
instalado) o usa `DATABASE_URL_PRUEBAS`. La app de escritorio usa el mismo servidor real en su prueba
de punta a punta.
