# Tabla de gestos y comandos (conteo de dedos)

Gestos muy simples: se muestra la mano de frente a la cámara y se **levantan dedos**. No importa la posición de la mano ni qué dedos exactos se levanten; el pulgar no se cuenta.
La página incluye una **Guía de gestos** con un dibujo de cada gesto y resalta el que se está reconociendo.

Índices MediaPipe: 0 muñeca · 1–4 pulgar · 5–8 índice · 9–12 medio · 13–16 anular · 17–20 meñique.
Referencia gráfica oficial: <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker>.

| Gesto | Mano izquierda (movimiento) | Mano derecha (brazo y pala) |
|---|---|---|
| ☝ 1 dedo | `AVANZAR` | `SUBIR_BRAZO` |
| ✌ 2 dedos | `RETROCEDER` | `BAJAR_BRAZO` |
| 3 dedos | `GIRAR_IZQUIERDA` | `CERRAR_PALA` |
| ✋ Mano abierta | `GIRAR_DERECHA` | `ABRIR_PALA` |
| ✊ Puño | reposo → `DETENER` | reposo → `DETENER` |

### Gestos con las dos manos a la vez (el mismo gesto en ambas)
| Gesto | Acción | Contrato |
|---|---|---|
| ☝☝ 1 dedo en las dos manos | Luz: alterna `LUZ_APAGAR` / `LUZ_ENCENDER` | `POST /movimiento` |
| ✌✌ 2 dedos en las dos manos | Silencio: alterna `SILENCIO_ACTIVAR` / `SILENCIO_DESACTIVAR` | `POST /movimiento` |
| ✋✋ Las dos manos abiertas | Ejecuta la primera DEMO de la unidad | `GET /vehiculos/1/demos` + `POST /demos/{id}/ejecutar` |
| ✊✊ Dos puños | `DETENER` inmediato (si hay una DEMO, la cancela) | `POST /movimiento` (+ `POST /vehiculos/1/demos/cancelar` si responde 409) |

- Luz, silencio y demo se envían **una sola vez** por gesto; para repetir hay que bajar las manos o cambiar de gesto.
- El estado de luz/sonido arranca como en CONTROL (luz encendida, sonido activo) y se actualiza solo cuando la API acepta la orden; es un **estimado**, no una lectura del dispositivo.
- Levanta las dos manos casi al mismo tiempo: si una se adelanta más de 250 ms, se toma primero como comando de una mano (y luego se detiene antes de la acción).
- Si hay un movimiento activo, se envía `DETENER` antes de la acción.
- El invitado no puede ejecutar DEMO (el servidor responde 403).

| Otro caso | Resultado |
|---|---|
| Pérdida o gesto ambiguo de la mano que manda ≥ 200 ms | `DETENER` | `DETENER` |
| Las dos manos con gestos distintos (ambos con comando) | conflicto → `DETENER` | conflicto → `DETENER` |

Para no mandar nada con una mano: ciérrala (puño) o sácala de la cámara.

## Geometría
- **Palma** = distancia 0→9; descarta manos demasiado lejanas (`palmaMinima`).
- **Dedo levantado** (índice, medio, anular, meñique): la punta está más lejos de la muñeca que la articulación PIP × **1.10** y el ángulo en la PIP es ≥ **120°** (dedo recto). No depende de la orientación de la mano.
- **Gesto** = número de dedos levantados: 0 puño, 1, 2, 3, 4 mano abierta.
- **Calibrar** comprueba con las manos abiertas que se vean los 4 dedos y que la lateralidad sea correcta.
- El vector **0→9** (inclinación) y la distancia **4–8 / palma** se calculan como diagnóstico.

Filtros: gesto estable **250 ms** · un movimiento activo · sin repetir el mismo comando · tras un DETENER de seguridad se exige reposo · al cambiar de mano (cuerpo ↔ mecanismo) se envía `DETENER` antes.
