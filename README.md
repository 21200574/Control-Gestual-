# Control Gestual IoT

Reconocimiento de gestos de ambas manos para controlar la excavadora IoT (entregable de la práctica 5.1, visión por computadora para IoT). Comparte la identidad visual de Control IoT.

Aplicación web **independiente** que detecta 21 puntos por mano con **MediaPipe Hand Landmarker** (JavaScript puro, Canvas, Fetch y WebSocket), interpreta gestos y los traduce a comandos del vehículo IoT de la API existente en AWS. **No modifica CONTROL, el backend ni RDS y no conecta hardware.**

- Repositorio: _(pega aquí la URL de GitHub)_ · Publicación: _(pega aquí la URL de Vercel)_

## Estructura
```
practica-5-1-cv-iot/
├── index.html
├── assets/
│   ├── favicon.svg
│   ├── css/styles.css
│   └── js/
│       ├── app.js               orquestación (cámara → modelo → gestos → controlador → REST/WSS → UI)
│       ├── config.js            URLs, versiones fijas de MediaPipe, umbrales, mapa gesto→comando (sin secretos)
│       ├── camera.js            getUserMedia, permisos y liberación de tracks
│       ├── hand-tracker.js      Hand Landmarker (modo VIDEO, numHands 2), solo fotogramas nuevos
│       ├── gesture-engine.js    funciones PURAS: landmarks → gesto (reutilizable en CONTROL)
│       ├── command-controller.js estados, filtro 250 ms, arbitraje, STOP, sin DOM
│       ├── api-client.js        Fetch/REST centralizado (timeout, errores, validación de catálogo)
│       ├── ws-client.js         WSS con reconexión de espera creciente
│       └── ui.js                único módulo que toca el DOM (textContent)
├── tests/                   pruebas con landmarks sintéticos y reloj simulado (31)
└── docs/                    CONTRATOS · GESTOS · INTEGRACION_CONTROL · PRUEBAS · SEGURIDAD
```

## Dependencias y versiones
| Recurso | Versión / origen |
|---|---|
| `@mediapipe/tasks-vision` | **0.10.14** (módulo y WASM, misma versión) vía jsDelivr |
| Modelo `hand_landmarker.task` | oficial de Google (float16/1) |
| Bootstrap | 5.3.3 (CSS por CDN) |
| Node (solo para pruebas) | 18+ — sin dependencias npm |

## Ejecutar en local
```bash
# Opción A: Live Server de VS Code (http://127.0.0.1:5500) · Opción B:
python -m http.server 8080      # http://localhost:8080
npm test                        # 31 pruebas
```
La cámara exige **HTTPS o localhost**. Para que el navegador pueda llamar a la API, el origen debe estar en el `CORS_ORIGINS` del backend (ver siguiente sección).

## Autorizar el origen en el backend (CORS y WSS)
En el `.env` del servidor (EC2) agrega los orígenes que uses y reinicia el servicio; no requiere cambiar código:
```
CORS_ORIGINS=https://21200574.github.io,http://localhost:8080,http://127.0.0.1:8080,http://localhost:5500,http://127.0.0.1:5500,https://TU-PROYECTO.vercel.app
```
El mismo listado lo usa el WebSocket (cabecera `Origin`). CORS **no** es autenticación: la app envía `Authorization: Bearer`.

## Uso
1. **Acceso**: correo y contraseña (o «Entrar como invitado»). Se carga el catálogo real y se abre el WSS.
2. **Iniciar cámara** → se cargan modelo y cámara. Comprueba que tu mano derecha se etiqueta «Derecha» (si no, usa «Invertir lateralidad»).
3. **Calibrar** (opcional): muestra las dos manos abiertas; comprueba que se ven los 4 dedos y la lateralidad.
4. Prueba en **modo local** (simula, no envía nada). Ajusta umbrales si hace falta.
5. **Habilitar envío** (exige cámara, sesión, WSS en línea, API disponible y DETENER en el catálogo). **DETENER** (botón o `Esc`) siempre tiene prioridad.

## Gestos (resumen; detalle en `docs/GESTOS.md`)
Se cuentan los dedos levantados de cada mano (la página trae una guía con dibujos):
1 dedo = avanzar / subir brazo · 2 dedos = retroceder / bajar brazo · 3 dedos = girar izquierda / cerrar pala · mano abierta = girar derecha / abrir pala (izquierda / derecha).
Con las dos manos a la vez: 1 dedo = luz · 2 dedos = silencio · manos abiertas = demo · dos puños = DETENER inmediato. Puño = reposo. Pérdida/ambigüedad ≥200 ms, conflicto, error o cámara cerrada = DETENER.

## Seguridad y límites
Ver `docs/SEGURIDAD.md`. Un evento WSS indica que la API registró y difundió la orden: **no** confirma ejecución física. No hay watchdog independiente en este módulo; con el hardware desconectado no se promete detención física.

## Publicar en Vercel
1. Sube el repositorio a GitHub (`git init`, `git add .`, commits descriptivos, `git push`).
2. Vercel → **Add New Project** → importa el repositorio → *Framework Preset: Other*, sin comando de build ni carpeta de salida (la raíz es estática).
3. Despliega, abre la URL HTTPS, autoriza la cámara y repite las pruebas (`docs/PRUEBAS.md`).
4. Agrega la URL de Vercel a `CORS_ORIGINS` del backend.

## Qué se verificó y qué falta
- Verificado aquí: sintaxis de todos los módulos y 31 pruebas automáticas (geometría con landmarks sintéticos, histéresis, filtros, STOP, conflictos, errores HTTP, respuestas tardías, sin ráfagas).
- **Pendiente de verificar por ti** (requiere cámara y red): MediaPipe real, etiquetas de lateralidad, umbrales con tus manos, REST/WSS contra AWS, Postman, Vercel y móvil. Registra los resultados en `docs/PRUEBAS.md`.
