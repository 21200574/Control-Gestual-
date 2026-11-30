# Cómo integrar el módulo CV en CONTROL (sin hacerlo todavía)

1. **Copiar** `gesture-engine.js`, `command-controller.js`, `hand-tracker.js`, `camera.js` y `config.js` (solo `GESTOS`, `CONTROL`, `GESTO_A_CLAVE`, `FAMILIA`) a `assets/js/cv/` de CONTROL.
2. **Adaptador de comandos**: `command-controller` solo necesita `enviar(clave) → Promise`. En CONTROL usa el envío existente (`commands.send(clave)` / `api.postMovimiento`) con las mismas claves (`adelante`, `atras`, `izquierda`, `derecha`, `brazo_arriba`, `brazo_abajo`, `pala_abrir`, `pala_cerrar`, `detener`). **No dupliques contratos** ni el mapeo de catálogo.
3. **Fuente de control exclusiva**: un selector «Joystick | Gestos». Al cambiar de fuente: `controlador.desarmar('cambio de fuente')` o `commands.stop(true)` (STOP) y deshabilitar la otra fuente.
4. **Convivencia**: el joystick y el CV no deben enviar a la vez; mientras la fuente CV esté activa, ignora el puntero del joystick.
5. **Cámara**: iniciar solo con acción del usuario; cerrar al ocultar la pestaña (ya implementado vía `desarmar`).
6. **WSS**: CONTROL ya tiene su socket compartido; no abras otro. Usa sus eventos para el indicador «último evento».
7. **Pruebas antes de integrar**: `npm test` (landmarks sintéticos y controlador).
8. **Seguridad**: mantener STOP por pérdida (200 ms), conflicto, ambos puños y fallos; no confiar en el cierre de página; el ESP32 debe tener su propio watchdog (ya detiene si cae el WebSocket).
