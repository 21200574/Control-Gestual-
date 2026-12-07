// Orquestación: cámara → MediaPipe → motor de gestos → controlador → REST/WSS → interfaz.
import { CONFIG, ETIQUETA } from './config.js?v=18';
import { crearCamara, compatible } from './camera.js?v=18';
import { crearRastreador, CONEXIONES } from './hand-tracker.js?v=18';
import { calibrar, clasificarMano } from './gesture-engine.js?v=18';
import { crearControlador, ESTADOS } from './command-controller.js?v=18';
import * as api from './api-client.js?v=18';
import { crearWs, resumirEvento } from './ws-client.js?v=18';
import * as ui from './ui.js?v=18';
import { crearAcceso, validarRol } from './acceso.js?v=19';

// Gemelo digital 3D (práctica 5.4): pantallita con el modelo de la excavadora.
let gemelo = null;
const nombreDeId = id => { const k = Object.entries(catalogo?.ids ?? {}).find(([, v]) => v.id_comando === id)?.[0]; return k ? ETIQUETA[k] : null; };
function sincronizarGemelo(estado) {
  if (!gemelo) return;
  const g = gemelo.estado();
  const real = estado === ESTADOS.ARMADO || estado === ESTADOS.ENVIANDO;
  if (estado === ESTADOS.ERROR) { if (g.modo === 'REAL') gemelo.falla('error del control'); return; }
  if (real && !(g.modo === 'REAL' && g.armado)) gemelo.armarReal();
  if (!real && g.modo === 'REAL') gemelo.usarDemo();
}

const $ = id => document.getElementById(id);
const video = $('video'), canvas = $('lienzo'), ctx = canvas.getContext('2d');

// Copia de trabajo: los umbrales se ajustan en la interfaz sin tocar config.js
const cfg = structuredClone(CONFIG);
cfg.GESTOS.espejo = cfg.ESPEJO;

const camara = crearCamara(video);
let rastreador = null, raf = 0, corriendo = false;
let calibrando = null;   // calibrando = { muestras: {izquierda:[],derecha:[]}, hasta }
const previo = { izquierda: null, derecha: null };
let catalogo = null, enviarComando = null;
let wsEstado = 'desconectado', apiOk = false;
let ultimaSolicitud = null;
let fotogramas = 0, ultimaFps = performance.now();

// ---------------------------------------------------------------- controlador
const controlador = crearControlador({
  config: cfg,
  enviar: clave => {
    if (!enviarComando) return Promise.reject(new Error('Sin sesión o catálogo'));
    return enviarComando(clave);
  },
  onEstado: ({ estado, activo, candidato, bloqueado }) => {
    sincronizarGemelo(estado);
    ui.estadoControlador(estado, activo, candidato, bloqueado);
    $('btn-rearme').hidden = estado !== ESTADOS.ERROR;
    if (estado === ESTADOS.ERROR || estado === ESTADOS.DESARMADO) ui.marcar('sw-envio', false);
    if (estado === ESTADOS.ERROR) ui.marcar('sw-local', false);
  },
  onComando: c => {
    const nombre = ETIQUETA[c.clave] ?? c.clave;
    if (c.tipo === 'simulado' && ETIQUETA[c.clave] && !['luz', 'silencio', 'demo'].includes(c.clave)) gemelo?.local(ETIQUETA[c.clave], 'gestos', 0);
    if (c.tipo === 'simulado') { ui.comando(`${nombre} (simulado, modo local)`); ui.http('— (modo local: no se envió)'); ui.log(`LOCAL: ${nombre}${c.motivo ? ` · ${c.motivo}` : ''}`); }
    if (c.tipo === 'solicitado') {
      ultimaSolicitud = { clave: c.clave, id_comando: catalogo?.ids[c.clave]?.id_comando ?? null };
      ui.comando(`${nombre} (solicitado)`); ui.http('esperando respuesta…'); ui.evento('esperando evento WSS…');
      ui.log(`SOLICITUD ${nombre}${c.motivo ? ` · ${c.motivo}` : ''}`);
    }
    if (c.tipo === 'aceptado') { ui.http(`HTTP aceptado (${nombre})`, true); ui.log(`HTTP aceptado: ${nombre}`, 'ok'); }
    if (c.tipo === 'error') { ui.http(`Error: ${c.error}`, false); ui.log(`HTTP error (${nombre}): ${c.error}`, 'mal'); }
    if (c.tipo === 'ignorado') ui.log(`Ignorado (${nombre}): ${c.motivo}`, 'aviso');
  },
  onAviso: m => ui.log(m, m.startsWith('ERROR') ? 'mal' : 'aviso'),
});

// ---------------------------------------------------------------- cámara y bucle
const aspecto = () => (video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3);

async function iniciarCamara() {
  const problema = compatible();
  if (problema) { ui.mensajeCamara(problema, true); ui.pastilla('p-camara', 'mal', 'No compatible'); return; }
  ui.habilitar('btn-iniciar', false);
  ui.pastilla('p-camara', 'aviso', 'Iniciando…');
  ui.mensajeCamara('Cargando el modelo de manos y la cámara…');
  try {
    rastreador = await crearRastreador(cfg.MEDIAPIPE);
    const { ancho, alto } = await camara.iniciar();
    ui.ajustarLienzo(canvas, ancho, alto);
    video.classList.toggle('espejo', cfg.ESPEJO);
    ui.mensajeCamara('');
    ui.pastilla('p-camara', 'ok', 'Activa');
    ui.habilitar('btn-cerrar', true); ui.habilitar('btn-calibrar', true);
    ui.log(`Cámara activa ${ancho}×${alto}. Modelo MediaPipe ${cfg.MEDIAPIPE.VERSION} cargado (2 manos).`, 'ok');
    if ($('sw-local').checked) controlador.iniciarLocal();
    corriendo = true;
    raf = requestAnimationFrame(bucle);
  } catch (e) {
    rastreador?.cerrar(); rastreador = null; camara.detener();
    ui.mensajeCamara(e.message, true);
    ui.pastilla('p-camara', 'mal', 'Error');
    ui.habilitar('btn-iniciar', true);
    ui.log(`Cámara/modelo: ${e.message}`, 'mal');
  }
}

function cerrarCamara(motivo = 'cámara cerrada') {
  corriendo = false; cancelAnimationFrame(raf);
  controlador.desarmar(motivo);                           // STOP si había envío real
  camara.detener();
  rastreador?.cerrar(); rastreador = null;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  calibrando = null;
  previo.izquierda = previo.derecha = null;
  ui.gesto('izquierda', '—'); ui.gesto('derecha', '—');
  ui.pastilla('p-camara', 'inactivo', 'Cerrada');
  ui.mensajeCamara('Cámara cerrada. Pulsa «Iniciar cámara».');
  ui.habilitar('btn-iniciar', true); ui.habilitar('btn-cerrar', false); ui.habilitar('btn-calibrar', false);
  ui.marcar('sw-envio', false);
  ui.log(`Cámara cerrada (${motivo}). Control desarmado.`, 'aviso');
}

// Etiqueta de MediaPipe → mano del usuario (ver INVERTIR_LATERALIDAD en config.js).
const manoDe = etiqueta => {
  const esLeft = String(etiqueta).toLowerCase() === 'left';
  return (cfg.INVERTIR_LATERALIDAD ? !esLeft : esLeft) ? 'izquierda' : 'derecha';
};

function bucle() {
  if (!corriendo) return;
  raf = requestAnimationFrame(bucle);
  const t = performance.now();
  let manos;
  try { manos = rastreador.detectar(video, t); }
  catch (e) { ui.log(`Error de detección: ${e.message}`, 'mal'); controlador.fallar('error de detección'); return; }
  if (manos === null) return;                              // fotograma repetido: no se vuelve a inferir

  fotogramas++;
  if (t - ultimaFps >= 1000) { $('fps').textContent = `${fotogramas} FPS`; fotogramas = 0; ultimaFps = t; }

  const asig = { izquierda: [], derecha: [] };
  for (const m of manos) asig[manoDe(m.etiqueta)].push(m);

  const resultado = { izquierda: null, derecha: null };
  for (const lado of ['izquierda', 'derecha']) {
    const lista = asig[lado];
    if (lista.length === 0) { previo[lado] = null; continue; }
    if (lista.length > 1) {                                // dos manos con la misma etiqueta: lateralidad dudosa
      resultado[lado] = { mano: lado, gesto: 'ambiguo', ambiguo: true, motivo: 'lateralidad duplicada', medidas: null };
      previo[lado] = null; continue;
    }
    const r = clasificarMano(lista[0].landmarks, lado, cfg.GESTOS, null, previo[lado], aspecto());
    previo[lado] = r.gesto;
    resultado[lado] = r;
  }

  dibujar(manos);
  textoGestos(resultado);
  calibrarSiToca(asig, t);
  controlador.actualizar({ t, izquierda: resultado.izquierda, derecha: resultado.derecha });
}

const NOMBRE_GESTO = { uno: '1 dedo', dos: '2 dedos', tres: '3 dedos', abierta: 'mano abierta', puno: 'puño', ambiguo: 'no reconocido' };

function textoGestos(res) {
  for (const lado of ['izquierda', 'derecha']) {
    const r = res[lado];
    if (!r) { ui.gesto(lado, 'sin mano'); continue; }
    const cmd = cfg.GESTO_A_CLAVE[lado][r.gesto];
    const extra = r.motivo || (cmd ? `→ ${ETIQUETA[cmd]}` : 'reposo');
    ui.gesto(lado, NOMBRE_GESTO[r.gesto] ?? r.gesto, extra);
    ui.resaltarGuia(lado, r.gesto);
  }
}

// ---------------------------------------------------------------- dibujo (Canvas sin espejo; se espeja la x)
function dibujar(manos) {
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const X = x => (cfg.ESPEJO ? 1 - x : x) * w;
  for (const m of manos) {
    const lado = manoDe(m.etiqueta);
    const color = lado === 'izquierda' ? '#5eead4' : '#fbbf24';
    ctx.lineWidth = Math.max(2, w / 320); ctx.strokeStyle = color; ctx.beginPath();
    for (const [a, b] of CONEXIONES) {
      ctx.moveTo(X(m.landmarks[a].x), m.landmarks[a].y * h);
      ctx.lineTo(X(m.landmarks[b].x), m.landmarks[b].y * h);
    }
    ctx.stroke();
    ctx.fillStyle = color;
    for (const p of m.landmarks) { ctx.beginPath(); ctx.arc(X(p.x), p.y * h, Math.max(3, w / 190), 0, Math.PI * 2); ctx.fill(); }
    const px = X(m.landmarks[0].x), py = m.landmarks[0].y * h;
    const texto = `${lado === 'izquierda' ? 'Izquierda' : 'Derecha'} · confianza lat. ${(m.score * 100).toFixed(0)}%`;
    ctx.font = `600 ${Math.max(13, w / 45)}px system-ui, sans-serif`;
    const ancho = ctx.measureText(texto).width + 12;
    const bx = Math.min(Math.max(px - ancho / 2, 2), w - ancho - 2), by = Math.min(py + 14, h - 28);
    ctx.fillStyle = 'rgba(8,14,24,.85)'; ctx.fillRect(bx, by, ancho, 24);
    ctx.fillStyle = color; ctx.fillText(texto, bx + 6, by + 17);
  }
}

// ---------------------------------------------------------------- calibración (manos abiertas, dedos arriba)
function terminarCalibracion() {
  calibrando = null; ui.habilitar('btn-calibrar', true); $('btn-calibrar').querySelector('span').textContent = 'Calibrar';
}

function calibrarSiToca(asig, t) {
  if (!calibrando) return;
  for (const lado of ['izquierda', 'derecha']) {
    if (asig[lado].length !== 1) continue;
    const c = calibrar(asig[lado][0].landmarks, cfg.GESTOS, aspecto());
    if (c) calibrando.muestras[lado].push(c);
  }
  const listos = ['izquierda', 'derecha'].filter(l => calibrando.muestras[l].length >= 15);
  if (listos.length < 2 && t <= calibrando.hasta) return;
  if (!listos.length) {
    ui.log('Comprobación cancelada: no se vieron las manos.', 'aviso');
    return terminarCalibracion();
  }
  for (const lado of ['izquierda', 'derecha']) {
    const lista = calibrando.muestras[lado];
    if (lista.length < 15) { ui.log(`Mano ${lado}: no se vio (revisa la lateralidad o la luz).`, 'aviso'); continue; }
    const cuatro = lista.filter(x => x.extendidos === 4).length / lista.length;
    if (cuatro >= 0.8) ui.log(`Mano ${lado}: se ven los 4 dedos ✓ (${Math.round(cuatro * 100)}%).`, 'ok');
    else ui.log(`Mano ${lado}: solo el ${Math.round(cuatro * 100)}% de las veces se ven los 4 dedos. Acerca la mano, mejora la luz o baja «Dedo levantado (°)».`, 'aviso');
  }
  terminarCalibracion();
}

$('btn-calibrar').addEventListener('click', () => {
  calibrando = { muestras: { izquierda: [], derecha: [] }, hasta: performance.now() + 6000 };
  $('btn-calibrar').querySelector('span').textContent = 'Comprobando…'; ui.habilitar('btn-calibrar', false);
  ui.log('Calibrar: muestra tus DOS manos abiertas, con los dedos separados, frente a la cámara (6 s máx.).');
});

// ---------------------------------------------------------------- sesión, catálogo, WSS y salud
const ws = crearWs({
  onEstado: e => {
    wsEstado = e;
    ui.pastilla('p-wss', e === 'en_linea' ? 'ok' : e === 'conectando' || e === 'reconectando' ? 'aviso' : 'mal',
      ({ en_linea: 'En línea', conectando: 'Conectando…', reconectando: 'Reconectando…', desconectado: 'Desconectado', rechazado: 'Rechazado' })[e] ?? e);
    if (e !== 'en_linea' && esEnvioReal()) controlador.fallar('WSS no disponible');
    if (e !== 'en_linea' && gemelo?.estado().modo === 'REAL') gemelo.falla('WSS no disponible');
    ui.log(`WSS: ${e}`, e === 'en_linea' ? 'ok' : 'aviso');
  },
  onEvento: m => {
    gemelo?.evento(m);
    if (m.tipo === 'estado_inicial') return ui.log('WSS: estado inicial recibido');
    const r = resumirEvento(m);
    if (r.id_vehiculo !== null && r.id_vehiculo !== cfg.VEHICLE_ID) return;       // otro vehículo
    let texto = `${r.tipo}${r.id_comando !== null ? ` · id_comando ${r.id_comando}` : ''}${r.fecha_hora ? ` · ${r.fecha_hora}` : ''}`;
    let coincide;
    if (r.tipo === 'movimiento_manual' && ultimaSolicitud?.id_comando != null) {
      coincide = r.id_comando === ultimaSolicitud.id_comando;
      texto += coincide ? ' · coincide con la solicitud' : ` · DISCREPANCIA (se pidió ${ultimaSolicitud.id_comando})`;
    }
    ui.evento(`${texto} — evento de comando, no confirmación del dispositivo`, coincide);
    ui.log(`WSS evento: ${texto}`, coincide === false ? 'mal' : 'info');
  },
  onFalla: motivo => { if (esEnvioReal()) controlador.fallar(motivo); },
});

const esEnvioReal = () => [ESTADOS.ARMADO, ESTADOS.ENVIANDO].includes(controlador.obtener().estado);

// Inicio de sesión desde la ventana «Iniciar sesión» (igual que Control IoT).
// rolEsperado: el tipo de cuenta elegido (Administrador, Cliente o Invitado).
async function abrirSesion(promesa, rolEsperado) {
  const r = await promesa;
  const malRol = validarRol(r.usuario, rolEsperado);
  if (malRol) {
    api.setToken(r.token);
    try { await api.cerrarSesion(); } catch { /* el token caduca solo */ }
    api.setToken('');
    throw new Error(malRol);
  }
  try {
    api.setToken(r.token);
    ui.sesion(r.usuario); acceso.usuario(r.usuario);
    ui.log(`Sesión iniciada como ${r.usuario.rol}.`, 'ok');
    await cargarCatalogo();
    ws.iniciar(api.getToken());
  } catch (e) {
    api.setToken(''); ui.sesion(null); acceso.usuario(null);
    ui.log(`Acceso: ${e.message}`, 'mal');
    throw e;
  }
}

async function cargarCatalogo() {
  const lista = await api.getComandos(cfg.VEHICLE_ID);
  catalogo = api.mapearCatalogo(lista);
  enviarComando = api.crearEnvio(catalogo, {
    inicial: cfg.INICIAL,
    onEstado: (estado, accion) => {
      ui.estadoAccesorios(estado);
      ui.log(`Acción enviada: ${ETIQUETA[accion] ?? accion}`, 'ok');
    },
  });
  ui.estadoAccesorios(cfg.INICIAL);
  const mapa = Object.entries(catalogo.ids).map(([k, v]) => `${ETIQUETA[k]}=${v.id_comando}`).join(', ');
  ui.log(`Catálogo real: ${mapa}`, 'ok');
  if (catalogo.faltan.length) ui.log(`Faltan en el catálogo: ${catalogo.faltan.map(k => ETIQUETA[k] ?? k).join(', ')}. Esos gestos no se enviarán.`, 'aviso');
}

async function cerrarSesion() {
  controlador.desarmar('sesión cerrada'); ui.marcar('sw-envio', false);
  ws.detener();
  try { await api.cerrarSesion(); } catch { /* el token caduca solo */ }
  api.setToken(''); catalogo = null; enviarComando = null;
  ui.sesion(null); acceso.usuario(null); ui.log('Sesión cerrada.', 'aviso');
}

const acceso = crearAcceso({
  entrar: ({ rol, correo, clave }) => abrirSesion(rol === 'INVITADO' ? api.entrarInvitado() : api.login(correo, clave), rol),
  salir: cerrarSesion,
});

// Salud real: API (GET /) y RDS (GET /salud/bd). Sin diagnóstico de RDS → «Sin verificar».
async function salud() {
  try { await api.ping(cfg.HEALTH_PATH); apiOk = true; ui.pastilla('p-api', 'ok', 'Disponible'); }
  catch { apiOk = false; ui.pastilla('p-api', 'mal', 'No disponible'); if (esEnvioReal()) controlador.fallar('API no disponible'); }
  if (!apiOk || !cfg.DB_HEALTH_PATH) return ui.pastilla('p-rds', 'inactivo', 'Sin verificar');
  try { await api.ping(cfg.DB_HEALTH_PATH); ui.pastilla('p-rds', 'ok', 'Disponible'); }
  catch (e) { ui.pastilla('p-rds', e.status === 404 ? 'inactivo' : 'mal', e.status === 404 ? 'Sin verificar' : 'No disponible'); }
}
salud(); setInterval(salud, cfg.HEALTH_EVERY_MS);

// ---------------------------------------------------------------- interruptores y botones
$('btn-iniciar').addEventListener('click', iniciarCamara);
$('btn-cerrar').addEventListener('click', () => cerrarCamara());

$('sw-local').addEventListener('change', e => {
  if (e.target.checked) { if (corriendo) controlador.iniciarLocal(); ui.log('Modo local: los gestos se simulan, no se envía nada.'); }
  else { controlador.desarmar('modo local apagado'); ui.marcar('sw-envio', false); }
});

$('sw-envio').addEventListener('change', e => {
  if (!e.target.checked) {
    controlador.desarmar('envío deshabilitado');
    if ($('sw-local').checked && corriendo) controlador.iniciarLocal();
    return ui.log('Envío deshabilitado.', 'aviso');
  }
  const falta = !corriendo ? 'Inicia la cámara primero.'
    : !api.hayToken() ? 'Inicia sesión primero.'
    : wsEstado !== 'en_linea' ? 'El WebSocket no está en línea.'
    : !apiOk ? 'La API no está disponible.'
    : !catalogo || catalogo.faltan.includes('detener') ? 'El catálogo no tiene DETENER.' : '';
  if (falta) { e.target.checked = false; return ui.log(`No se habilitó el envío: ${falta}`, 'aviso'); }
  controlador.armar();
  ui.log('ENVÍO HABILITADO (ARMADO). Las órdenes se envían al servidor.', 'aviso');
});

$('btn-rearme').addEventListener('click', () => {
  controlador.reiniciar(); ui.marcar('sw-envio', false); ui.marcar('sw-local', false);
  ui.log('Rearmado manual: estado DESARMADO. Elige modo local o habilita el envío.', 'aviso');
});

function detenerYa() {
  controlador.detener('botón DETENER');
  // Con el envío deshabilitado igualmente se intenta un STOP por REST (es inocuo y es lo seguro).
  if (!esEnvioReal() && enviarComando && catalogo?.ids.detener) {
    enviarComando('detener').then(() => ui.log('STOP enviado por REST (botón).', 'ok'), e => ui.log(`STOP no confirmado: ${e.message}`, 'mal'));
  }
}
$('btn-detener').addEventListener('click', detenerYa);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { detenerYa(); } });

document.addEventListener('visibilitychange', () => { if (document.hidden && corriendo) { controlador.desarmar('página oculta'); ui.marcar('sw-envio', false); } });
window.addEventListener('offline', () => { if (esEnvioReal()) controlador.fallar('pérdida de red'); });
window.addEventListener('pagehide', () => { camara.detener(); });

// ---------------------------------------------------------------- ajustes de umbrales (en memoria)
const AJUSTES = [
  ['a-estable', cfg.CONTROL, 'estableMs'], ['a-perdida', cfg.CONTROL, 'perdidaMs'],
  ['a-factor', cfg.GESTOS, 'factorExtendido'], ['a-ext', cfg.GESTOS, 'anguloExtendido'],
];
for (const [id, obj, clave] of AJUSTES) {
  const el = $(id); el.value = obj[clave];
  el.addEventListener('change', () => {
    const v = Number(el.value);
    if (!Number.isFinite(v) || v < 0) { el.value = obj[clave]; return; }
    obj[clave] = v;
    ui.log(`Ajuste ${clave} = ${v}`);
  });
}
$('sw-invertir').checked = cfg.INVERTIR_LATERALIDAD;
$('sw-invertir').addEventListener('change', e => { cfg.INVERTIR_LATERALIDAD = e.target.checked; ui.log(`Lateralidad invertida: ${e.target.checked ? 'sí' : 'no'}`); });

// ---------------------------------------------------------------- arranque
ui.leyenda([
  ['uno', '1 dedo', 'AVANZAR', 'SUBIR_BRAZO'],
  ['dos', '2 dedos', 'RETROCEDER', 'BAJAR_BRAZO'],
  ['tres', '3 dedos', 'GIRAR_IZQUIERDA', 'CERRAR_PALA'],
  ['abierta', 'Mano abierta', 'GIRAR_DERECHA', 'ABRIR_PALA'],
  ['puno', 'Puño', 'Reposo (se detiene)', 'Reposo (se detiene)'],
  ['par_uno', '1 dedo en las dos manos', 'LUZ: encender / apagar'],
  ['par_dos', '2 dedos en las dos manos', 'SILENCIO: activar / desactivar'],
  ['par_abierta', 'Las dos manos abiertas', 'DEMO: ejecutar'],
  ['par_puno', 'Dos puños', 'DETENER inmediato'],
]);
ui.estadoControlador(ESTADOS.DESARMADO, null, null, false);
ui.pastilla('p-camara', 'inactivo', 'Cerrada');
ui.pastilla('p-wss', 'inactivo', 'Desconectado');
ui.pastilla('p-api', 'aviso', 'Comprobando…');
ui.pastilla('p-rds', 'inactivo', 'Sin verificar');
ui.sesion(null);
acceso.abrir();                                   // igual que Control IoT: al entrar se pide la sesión
const incompat = compatible();
if (incompat) { ui.mensajeCamara(incompat, true); ui.habilitar('btn-iniciar', false); ui.log(incompat, 'mal'); }
ui.log('Aplicación lista. Inicia desarmada y en modo local. No se graba ni se envía video.');
import('./twin/mini-gemelo.js?v=18')
  .then(m => m.montarGemelo({ contenedor: $('gemelo-slot'), idVehiculo: () => cfg.VEHICLE_ID, nombrePorId: nombreDeId, onAviso: a => ui.log(`Gemelo: ${a}`, 'aviso') }))
  .then(g => { gemelo = g; sincronizarGemelo(controlador.obtener().estado); ui.log('Gemelo digital 3D cargado (modo local = simulación).', 'ok'); })
  .catch(e => ui.log(`No se pudo cargar el gemelo 3D: ${e.message}`, 'mal'));
