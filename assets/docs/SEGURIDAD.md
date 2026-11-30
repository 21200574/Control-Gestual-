# Lista de seguridad

- [x] Inicia DESARMADO y en modo local; el envío exige habilitarlo explícitamente (cámara activa, sesión, WSS en línea, API disponible, catálogo con DETENER).
- [x] HTTPS y WSS únicamente (`config.js`). Sin `http://` ni `ws://`.
- [x] Sin secretos en el repositorio: el token solo vive en memoria; `.gitignore` excluye `.env`.
- [x] No se graba ni se envía video/imágenes a ningún servidor (el procesamiento es local en el navegador).
- [x] Todo texto remoto se muestra con `textContent` (nunca `innerHTML`).
- [x] Identificadores validados: `id_vehiculo` y `id_comando` salen del catálogo real; rutas validadas.
- [x] CORS no se usa como autenticación: se envía `Authorization: Bearer` y el backend valida rol y acceso.
- [x] STOP por: botón, tecla Esc, ambos puños, conflicto, pérdida ≥200 ms, cámara cerrada, página oculta, error HTTP/WSS.
- [x] Sin reproducir comandos tras reconectar; rearme manual obligatorio tras un error.
- [ ] Autorizar el origen de Vercel en el backend (`CORS_ORIGINS` del `.env`) — ver README.
- [ ] No hay watchdog independiente en el vehículo para esta práctica: **no se promete detención física**.
