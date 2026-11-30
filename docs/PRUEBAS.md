# Registro de pruebas (llenar con tus observaciones y evidencias)

Estado de las pruebas automáticas: `npm test` → 31 pruebas con landmarks sintéticos y reloj simulado (geometría, histéresis, filtro 250 ms, pérdida 200 ms, conflicto, ambos puños, error HTTP, respuestas tardías, sin ráfagas). **Las pruebas con cámara, MediaPipe real, Postman y Vercel las ejecutas tú.**

Hardware: **desconectado** (no se prueba el ESP32 en esta práctica).

| ID | Prueba | Esperado | Observado | Resultado | Evidencia |
|---|---|---|---|---|---|
| A1 | Modo local, ambas manos | 21 puntos por mano, etiqueta Izquierda/Derecha correcta y espejo coherente | | | |
| B1 | Izquierda: 1 dedo | `AVANZAR`; HTTP 200; evento `movimiento_manual` en Postman con el mismo `id_comando` | | | |
| B2 | Izquierda: 2 dedos | `RETROCEDER` | | | |
| B3 | Izquierda: 3 dedos | `GIRAR_IZQUIERDA` | | | |
| B4 | Izquierda: mano abierta | `GIRAR_DERECHA` | | | |
| B5 | Derecha: 1 dedo | `SUBIR_BRAZO` | | | |
| B6 | Derecha: 2 dedos | `BAJAR_BRAZO` | | | |
| B7 | Derecha: 3 dedos | `CERRAR_PALA` | | | |
| B8 | Derecha: mano abierta | `ABRIR_PALA` | | | |
| B10 | Dos manos con 1 dedo | `LUZ_APAGAR` y luego `LUZ_ENCENDER` (alterna); evento WSS | | | |
| B11 | Dos manos con 2 dedos | `SILENCIO_ACTIVAR` / `SILENCIO_DESACTIVAR`; evento WSS | | | |
| B12 | Dos manos abiertas | DEMO ejecutada (HTTP 202); eventos `demo_inicio`/`demo_movimiento` | | | |
| B9 | Botón DETENER / Esc | `DETENER` + evento WSS | | | |
| C1 | Cambiar de dirección | solo 1 solicitud nueva (misma familia); DETENER antes si cambia de familia | | | |
| C2 | Perder una mano ≥200 ms | `DETENER`; no se reanuda al volver | | | |
| C3 | Cerrar cámara con movimiento activo | `DETENER` y estado DESARMADO | | | |
| C4 | Ambos puños | `DETENER` inmediato | | | |
| C5 | Ráfagas | un gesto sostenido = 1 solicitud (revisar Network en DevTools) | | | |
| D1 | Cortar WSS (DevTools → Offline o bloquear) | ERROR, desarmado, exige «Rearmar» | | | |
| D2 | Error HTTP (token inválido / 401 / 503) | ERROR, sin reenvío | | | |
| D3 | Pérdida de red | ERROR; **no** afirmar STOP remoto sin red | | | |
| E1 | Escritorio y móvil | interfaz usable, Canvas alineado, relación de aspecto | | | |
| E2 | Permiso de cámara denegado | mensaje claro, sin errores | | | |
| E3 | HTTPS en Vercel | sin mixed content, modelo/WASM cargan | | | |
