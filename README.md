# Ashfal · servidor del mundo compartido (v0.1, etapa A)

Servidor Node **sin dependencias** que ejecuta la lógica REAL del juego (la misma del `index.html`) y la comparte entre jugadores.

## Qué hace
- **Un mundo para todos**: regiones, situaciones (escasez, epidemias, asedios…), mercado, jefes derrotados, reputación de facciones, casos, noticias y crónica son compartidos.
- **Reloj del servidor**: una hora del mundo cada `HOUR_MS` ms (por defecto 60 000 → 1 día del mundo = 24 min reales). Corre aunque no haya nadie conectado; al arrancar se pone al día (máx. 72 h).
- **Cada jugador** tiene su personaje (inventario, nivel, ubicación, misiones, combate…).
- **Autoritativo**: el cliente solo manda "quiero hacer X" (`call`); el servidor ejecuta la lógica, valida y devuelve el resultado. El cliente no puede cambiar su estado directamente.
- **Persistencia**: `data/world.json` (+ `.bak`) y `data/users.json`, cada 15 s si hay cambios y al cerrar.

## Arrancar en tu ordenador
```
node server.js            # http://localhost:8787  (también sirve index.html)
curl localhost:8787/health
```
Variables: `PORT`, `HOUR_MS`, `DATA_DIR`, `WORLD_SEED`, `MAX_PLAYERS` (30), `ALLOWED_ORIGINS` (lista separada por comas; vacío = cualquiera).

## Publicarlo en internet (Render, gratis)
1. Sube esta carpeta a un repositorio de GitHub.
2. En render.com → New → **Web Service** → elige el repo. Runtime **Node**, Build command vacío, Start command `node server.js`.
3. Añade un **Disk** (almacenamiento persistente) montado en `/var/data` y la variable `DATA_DIR=/var/data`. Sin disco el mundo se pierde en cada reinicio.
4. Variables opcionales: `ALLOWED_ORIGINS=https://pitrox16.github.io`.
5. Render te da una URL `https://tu-servicio.onrender.com`; el WebSocket es `wss://tu-servicio.onrender.com/ws`.
> El plan gratis de Render **duerme** el servicio sin tráfico (y con él, el reloj). Para un mundo que no se detenga hace falta un plan de pago o un VPS barato (cualquier sitio con Node 18+ vale).

## Actualizar a una versión nueva del juego
```
node build-engine.js ruta/al/nuevo/index.html     # regenera engine-parts/ para que el servidor use la lógica nueva
cp ruta/al/nuevo/index.html index.html
```

## Protocolo (JSON por WebSocket `/ws`)
| Cliente → servidor | Respuesta |
|---|---|
| `{t:"hello",name,token?}` | `welcome` con `uid`, `token` (solo la primera vez; guárdalo), reloj, `hasChar`, `state`, `shared` |
| `{t:"create",opts:{name,classKey,origin,difficulty,traits,alloc,look}}` | `state` |
| `{t:"call",id,m,a:[...]}` | `result {id,ok,err,out:[[toast\|log\|modal,…]],state}` |
| `{t:"ping"}` | `pong` |
Servidor → todos: `clock {day,hour,rolled}` cada hora del mundo y `shared {…}` cuando cambia algo compartido.

## Seguridad (lo que ya hace)
- Lista blanca de 50 acciones; el resto (`newGame`, `applyOps`, `registerDecision`…) se rechaza.
- Argumentos: solo enteros 0–9999, booleanos o textos `[A-Za-z0-9_@.-]` de ≤60; sin objetos.
- En combate solo combate; fuera de combate no se puede `act/endTurn/flee…`; `beginCombat` sin argumentos (nada de elegir jefe).
- `equip` exige tener el objeto y `sellGear` exige cantidad (corrigen dos fallos que encontró la auditoría).
- Límite de ritmo (10 msg/s), mensajes ≤16 KB, token propio por jugador (se guarda su hash), reconexión desplaza a la sesión anterior.

## Pruebas (`npm test`)
- `t_server.js`: 2 jugadores reales por WebSocket, reloj común, reputación/jefes compartidos, trampas, flood, reconexión.
- `t_conc.js`: dos jefes distintos a la vez sin interferirse.
- `fuzz.js`: ~13 000 llamadas con argumentos extremos a todas las acciones; mira scrap/objetos/stats imposibles.

## Límites conocidos (honestos)
1. **Exploración por el mapa isométrico** (abrir cofres, caminar, enemigos que persiguen) sigue siendo del cliente: el botín de los contenedores no está validado por el servidor. Falta la etapa C.
2. **Viaje**: el servidor valida que el destino sea contiguo, pero no que el jugador haya caminado hasta el borde del mapa.
3. **Efectos diarios por jugador** (ventajas de facción cada 5 días, mantenimiento del asentamiento) los recibe hoy un jugador "fantasma" del mundo, no los reales. Las consecuencias programadas de casos sí se entregan al jugador que las provocó.
4. Los logros / Salón de la Fama / cápsula siguen siendo locales del navegador.
5. Cuentas: de momento `token` propio por jugador. Integrar Firebase Auth (verificar el ID token en `hello`) queda para la etapa B.
6. **El cliente aún no está conectado**: `index.html` todavía no tiene el botón "Mundo compartido" (etapa B). Hoy puedes probar el servidor con `t_server.js` o con tu propio cliente.

## Etapa B (cliente conectado)
`index.html` (versión 109) ya incluye el botón **🌍 Mundo compartido**: dirección del servidor (`ws://…/ws` o `wss://…`), nombre, creación de personaje en el servidor, y todas las acciones del juego pasan por el servidor (el navegador solo muestra). Probado con Playwright: conexión, creación, viaje, combate por el mapa (`engage`), botín por instancia, reconexión con token.
Límites actuales: sin cuenta Firebase (token propio por navegador), ventajas diarias de facción por jugador pendientes, sin validación de posición en el mapa.

## Etapa C (parcial): día personal por jugador
Cada día del mundo, además del día compartido, el servidor ejecuta para cada jugador vivo (fuera de combate) la parte personal: ventajas/castigos de facción (según la reputación compartida), contratos caducados, curación de heridas y mantenimiento de equipo. Los avisos se guardan y llegan en su siguiente acción. Test: `t_daily.js`. Pendiente: Firebase Auth, validar posición en el mapa.

## Cuentas (Firebase Auth)
Si el jugador ha iniciado sesión en el juego, el cliente envía su ID token en el `hello`. El servidor lo verifica (firma RS256 con los certificados públicos de Google, audiencia, emisor, caducidad) sin dependencias, y el personaje queda ligado a la cuenta (`fb_<uid>`): se recupera desde cualquier dispositivo. Variables: `FIREBASE_PROJECT_ID` (por defecto `ashfal-el-legado-del-yermo`), `REQUIRE_AUTH=1` para rechazar a quien no tenga cuenta. Test: `t_auth.js` (con claves de prueba; la descarga real de certificados de Google no se ha podido probar desde el entorno de desarrollo, solo la lógica).

## Estructura plana (para subir a GitHub desde la web o el móvil)
Todos los archivos están en la raíz, sin carpetas. `index.html` es el juego y también la fuente de la lógica: el servidor extrae sus scripts al arrancar (no hace falta `engine-parts/`). Solo se sirve `index.html` por HTTP; el resto del código no es accesible desde fuera.
