import React, { useState, useRef, useEffect } from "react";
import * as THREE from "three";

/* =============================================================================
   K-HOLE 3D — un camping en el fondo de un hoyo
   First-person (three.js r128) · terror ambiental · sonido procedural ·
   conversaciones profundas donde las CREENCIAS cambian (persuadir = salir).
   Mundo, vecinos y sucesos generados proceduralmente. Todo en un archivo.
   ============================================================================= */

/* ---------- utilidades ---------- */
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mixc = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], t)));
const rgb = (c, a) => (a == null ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
const hex = (c) => (c[0] << 16) | (c[1] << 8) | c[2];
function mulberry32(seed) { return function () { let t = (seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const rint = (rng, a, b) => Math.floor(rng() * (b - a + 1)) + a;

/* ---------- paletas por fase (tintadas por lucidez hacia el frío) ---------- */
const PAL = {
  day:   { fog: [54, 44, 40], sky: [206, 198, 184], fire: [255, 150, 70], amb: [70, 64, 70], glow: [255, 226, 190] },
  night: { fog: [16, 20, 28],  sky: [22, 30, 48],   fire: [255, 138, 64], amb: [30, 38, 52], glow: [200, 222, 230] },
};
const COLD = [60, 76, 84];
const wash = (c, L) => mixc(c, COLD, (L / 100) * 0.55);

/* ---------- contenido narrativo ---------- */
const DREAM_FRAGMENTS = [
  "El círculo de cielo está sobre tu cara, al alcance de la mano, y aun así no llegas.",
  "La figura te tiende la mano desde el borde. Tus dedos la atraviesan como humo.",
  "Las tiendas del camping son todas la tuya. En cada una duerme alguien con tu cara.",
  "Subes la pared durante horas. Cuando miras abajo, no te has movido.",
  "La figura dice tu nombre sin abrir la boca. Lo reconoces. No recuerdas el suyo.",
  "El agua del arroyo devuelve un reflejo que saluda medio segundo tarde.",
  "Hay una escalera apoyada en la pared. Cada peldaño que subes añade dos por debajo.",
  "Mara te da un plato caliente. Cuando lo miras, está vacío, y siempre lo estuvo.",
];
const DREAD = [
  "Cuentas las tiendas. Hay una más que ayer. No preguntas de quién.",
  "El fuego está encendido pero no calienta. Nadie más lo nota.",
  "Por un segundo el cielo está bajo tus pies, y tú colgando.",
  "Hay un plato caliente en tu tienda. No recuerdas haber entrado.",
  "Las paredes están un poco más juntas que ayer. Mides con los brazos. No te lo dices.",
  "Alguien al fondo repite, palabra por palabra, lo último que pensaste.",
];
const PIECE_LABEL = { truth: "la verdad", rope: "la cuerda", blessing: "la despedida" };
const PIECE_DESC = {
  truth: "Sela te ha dicho dónde se sube: la grieta detrás del arroyo.",
  rope: "Tobi te ha dado su cuerda buena, la de antes.",
  blessing: "Mara te ha dado su despedida y la ruta para no matarte subiendo.",
};

/* ---------- generación de vecinos ---------- */
const NAMES = ["Noa", "Eli", "Vera", "Bruno", "Lena", "Iván", "Cira", "Olmo", "Rai", "Mei", "Darío", "Sol", "Tama", "Edu"];
const CAMPER_ARCHETYPES = [
  { id: "creyente", role: "quien reza al borde", traits: "devoto, esperanzado, frágil", wound: "Cree que la figura es algo divino que un día bajará a por todos. Reza al borde cada noche.", info: "Jura que la figura le susurró un nombre una noche. Tu nombre." },
  { id: "roto", role: "quien ya casi no habla", traits: "apagado, ausente, lentísimo", wound: "Lo intentó tantas veces que dejó de intentarlo. Ahora casi no está aquí.", info: "Recuerda que hubo otros que subieron. No recuerda si alguno volvió." },
  { id: "alegre", role: "quien insiste en que se está bien", traits: "jovial, evasivo, tenazmente positivo", wound: "Sonríe para no derrumbarse. Si admite que quiere salir, se rompe entero.", info: "Sabe todos los chismes del campamento, hasta los que hacen daño." },
  { id: "vigilante", role: "quien cuenta las tiendas", traits: "paranoica, observadora, en tensión", wound: "Cuenta las tiendas cada noche porque a veces sobra una. O falta.", info: "Ha visto cosas moverse en la pared del hoyo cuando nadie mira." },
  { id: "sonador", role: "quien también sueña con la figura", traits: "soñador, melancólico, íntimo", wound: "Sueña con la figura igual que tú, y despierta llorando igual que tú.", info: "En sus sueños la figura está cada noche más cerca del borde. En los tuyos también." },
  { id: "mercader", role: "quien cambia favores por silencio", traits: "astuta, transaccional, reservada", wound: "Sobrevive sabiendo lo que cada uno esconde. El saber es su moneda.", info: "Sabe quién guarda una cuerda buena, y quién conoce de verdad el camino de subida." },
];

function makePillars(rng) {
  const j = (v) => clamp(v + rint(rng, -6, 6));
  return {
    mara: {
      key: "mara", name: "Mara", role: "quien cuida el fuego", archetype: "guardiana", color: [224, 150, 86], body: "round",
      wound: "Intentó salir una vez y perdió a alguien en la subida. Ahora mantiene a todos calientes y bien comidos para que nadie más lo intente. El calor es su forma de reteneros.",
      traits: "cálida, maternal, terca, con un miedo hondo a volver a perder a alguien", holds: "blessing",
      info: "Sabe rutas en la pared que nadie más conoce, pero antes muerta que decirlas.",
      state: { trust: j(34), affection: j(48), fear: j(6), resentment: 0, dependency: j(12), lucidity: j(24) },
      beliefs: { impossible: j(78), playerLeaving: j(8) }, memory: "", lastDayTalked: 0, lastTopics: [], history: [],
    },
    tobi: {
      key: "tobi", name: "Tobi", role: "quien colecciona e intercambia", archetype: "acumulador", color: [201, 168, 74], body: "thin",
      wound: "Está convencido de que cuando reúna lo suficiente estará listo para irse «cuando sea el momento». El momento nunca llega. Coleccionar es su forma de no irse jamás.",
      traits: "nervioso, ansioso, generoso a medias, aferrado a sus cosas como a un salvavidas", holds: "rope",
      info: "Guarda una cuerda buena de las de antes, su posesión más preciada.",
      state: { trust: j(25), affection: j(20), fear: j(16), resentment: j(3), dependency: j(6), lucidity: j(12) },
      beliefs: { impossible: j(64), playerLeaving: j(10) }, memory: "", lastDayTalked: 0, lastTopics: [], history: [],
    },
    sela: {
      key: "sela", name: "Sela", role: "quien ya lo sabe", archetype: "lúcida", color: [120, 156, 166], body: "tall",
      wound: "Ya sabe que es un hoyo del que se sale. Lo intentó. Falló. El fallo rompió algo dentro. Es la única que habla claro, y por eso todos la evitan. La mayor aliada del protagonista y, a la vez, la advertencia de lo que hace demasiada lucidez.",
      traits: "lúcida, amarga, directa, un poco temible, honesta hasta hacer daño", holds: "truth",
      info: "Conoce el punto exacto por el que se sube: la grieta detrás del arroyo.",
      state: { trust: j(16), affection: j(10), fear: 0, resentment: j(24), dependency: 0, lucidity: 95 },
      beliefs: { impossible: 6, playerLeaving: j(40) }, memory: "", lastDayTalked: 0, lastTopics: [], history: [],
    },
  };
}

function generateNpcs(rng) {
  const npcs = makePillars(rng);
  const arche = [...CAMPER_ARCHETYPES].sort(() => rng() - 0.5);
  const names = [...NAMES].sort(() => rng() - 0.5);
  const n = rint(rng, 2, 3);
  const palette = [[150, 120, 170], [120, 170, 140], [180, 130, 110], [110, 140, 175], [170, 160, 120]];
  for (let i = 0; i < n; i++) {
    const a = arche[i]; const nm = names[i];
    npcs["c" + i] = {
      key: "c" + i, name: nm, role: a.role, archetype: a.id, color: palette[i % palette.length], body: pick(rng, ["round", "thin", "tall"]),
      wound: a.wound, traits: a.traits, holds: null, info: a.info,
      state: { trust: rint(rng, 10, 30), affection: rint(rng, 10, 30), fear: rint(rng, 5, 25), resentment: rint(rng, 0, 20), dependency: rint(rng, 0, 15), lucidity: rint(rng, 10, 50) },
      beliefs: { impossible: rint(rng, 45, 90), playerLeaving: rint(rng, 5, 25) }, memory: "", lastDayTalked: 0, lastTopics: [], history: [],
    };
  }
  return npcs;
}

/* posiciones en círculo alrededor del fuego */
function placeNpcs(npcs, rng, radius) {
  const keys = Object.keys(npcs); const step = (Math.PI * 2) / keys.length;
  keys.forEach((k, i) => {
    const ang = i * step + rng() * 0.3;
    const r = radius * (0.45 + rng() * 0.32);
    npcs[k].pos = { x: Math.cos(ang) * r, z: Math.sin(ang) * r, ang };
  });
  return npcs;
}

/* ============================================================================
   AUDIO PROCEDURAL — ambiente por fase, viento, fuego, susurros, sustos
   ============================================================================ */
class AudioEngine {
  constructor() { this.ctx = null; this.master = null; this.nodes = []; this.muted = false; this.noise = null; }
  start() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0; this.master.connect(this.ctx.destination);
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.22, this.ctx.currentTime + 2);
    // buffer de ruido reutilizable
    const len = this.ctx.sampleRate * 2; const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noise = buf;
  }
  resume() { if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); }
  setMuted(m) { this.muted = m; if (this.master && this.ctx) this.master.gain.linearRampToValueAtTime(m ? 0 : 0.22, this.ctx.currentTime + 0.3); }
  clear() { this.nodes.forEach((n) => { try { n.stop && n.stop(); n.disconnect && n.disconnect(); } catch (e) {} }); this.nodes = []; }
  ambient(phase, lucidity, dream) {
    if (!this.ctx) return; this.clear();
    const t = this.ctx.currentTime;
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass";
    lp.frequency.value = dream ? 380 : phase === "night" ? 680 : 1300; lp.connect(this.master);
    const drone = (f, type, g, det) => { const o = this.ctx.createOscillator(), gn = this.ctx.createGain(); o.type = type; o.frequency.value = f; o.detune.value = det || 0; gn.gain.value = 0; o.connect(gn); gn.connect(lp); o.start(); gn.gain.linearRampToValueAtTime(g, t + 3); this.nodes.push(o, gn); };
    // viento del hoyo (ruido filtrado)
    const wind = this.ctx.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wf = this.ctx.createBiquadFilter(); wf.type = "bandpass"; wf.frequency.value = phase === "night" ? 320 : 520; wf.Q.value = 0.7;
    const wg = this.ctx.createGain(); wg.gain.value = 0; wind.connect(wf); wf.connect(wg); wg.connect(this.master); wind.start();
    wg.gain.linearRampToValueAtTime(dream ? 0.05 : 0.09, t + 4); this.nodes.push(wind, wf, wg);
    if (dream) { drone(56, "sawtooth", 0.3); drone(84, "triangle", 0.18, 13); drone(113, "sine", 0.12, -15);
      const lfo = this.ctx.createOscillator(), lg = this.ctx.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 200; lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); this.nodes.push(lfo, lg);
    } else if (phase === "night") { drone(68, "sawtooth", 0.3); drone(102, "sine", 0.18, 6); drone(96, "sine", 0.15, -8); }
    else { drone(110, "sine", 0.42); drone(165, "sine", 0.2, 4); drone(220, "triangle", 0.07, -3); }
    if (lucidity > 22) { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = "sine"; o.frequency.value = 1720 + lucidity * 4; g.gain.value = Math.min(0.05, (lucidity - 22) / 100 * 0.06); o.connect(g); g.connect(this.master); o.start(); this.nodes.push(o, g); }
  }
  blip(f = 300, dur = 0.12, type = "sine", g = 0.1) {
    if (!this.ctx || this.muted) return; const t = this.ctx.currentTime; const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
    o.type = type; o.frequency.value = f; o.connect(gn); gn.connect(this.master); gn.gain.value = 0; gn.gain.linearRampToValueAtTime(g, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.start(t); o.stop(t + dur + 0.02);
  }
  whisper() {
    if (!this.ctx || this.muted) return; const t = this.ctx.currentTime; const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900 + Math.random() * 1400; bp.Q.value = 6;
    const g = this.ctx.createGain(); const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    src.connect(bp); bp.connect(g); if (pan) { g.connect(pan); pan.connect(this.master); pan.pan.value = Math.random() * 2 - 1; } else g.connect(this.master);
    g.gain.value = 0; g.gain.linearRampToValueAtTime(0.12, t + 0.15); g.gain.linearRampToValueAtTime(0, t + 0.6 + Math.random() * 0.5); src.start(t); src.stop(t + 1.4);
    // barrido de frecuencia para sensación de voz
    bp.frequency.linearRampToValueAtTime(bp.frequency.value + (Math.random() * 600 - 300), t + 0.6);
  }
  scare() {
    if (!this.ctx || this.muted) return; const t = this.ctx.currentTime;
    [55, 58, 110, 220].forEach((f, i) => { const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = i * 7; o.connect(g); g.connect(this.master); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.start(t); o.stop(t + 1.2); });
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; const hp = this.ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 2000; const g = this.ctx.createGain(); src.connect(hp); hp.connect(g); g.connect(this.master); g.gain.value = 0.18; g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); src.start(t); src.stop(t + 0.5);
  }
}

/* ============================================================================
   ESCENA 3D — el hoyo, el campamento, la figura, el render-loop y los controles
   ============================================================================ */
class Scene3D {
  constructor(container, world, npcs, audio) {
    this.container = container; this.world = world; this.npcs = npcs; this.audio = audio;
    this.state = { lucidity: 8, phase: "day", figureNight: false, dream: false, paused: false };
    this.onProximity = () => {}; this.onGazeFigure = () => {};
    this.input = { move: null, look: null, fwd: 0, strafe: 0, keys: {} };
    this.yaw = 0; this.pitch = 0; this.targetYaw = null; this.nearKey = null; this.gazeT = 0; this.gazedThisNight = false;
    this.climb = null; this.clock = 0; this.lastT = performance.now();
    this._init();
  }

  _init() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h); this.container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 400);
    this.camera.rotation.order = "YXZ"; this.camera.position.set(0, 1.6, this.world.radius * 0.6);

    const p = PAL[this.state.phase], L = this.state.lucidity;
    this.fog = new THREE.FogExp2(hex(wash(p.fog, L)), this.world.fogDensity);
    this.scene.fog = this.fog; this.scene.background = new THREE.Color(hex(wash(p.fog, L)));

    // luces
    this.hemi = new THREE.HemisphereLight(hex(p.sky), hex(p.amb), 0.55); this.scene.add(this.hemi);
    this.fire = new THREE.PointLight(hex(p.fire), 1.4, this.world.radius * 2.2, 2); this.fire.position.set(0, 1.1, 0); this.scene.add(this.fire);

    this._buildHole(); this._buildFloor(); this._buildCampfire(); this._buildProps(); this._buildNpcs(); this._buildSky(); this._buildFigure();

    this._bindInput();
    this._loop = this._loop.bind(this); this._raf = requestAnimationFrame(this._loop);
    this._onResize = () => { const W = this.container.clientWidth, H = this.container.clientHeight; this.renderer.setSize(W, H); this.camera.aspect = W / H; this.camera.updateProjectionMatrix(); };
    window.addEventListener("resize", this._onResize);
  }

  _rockTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
    x.fillStyle = "#2a2420"; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) { const v = Math.random() * 40; x.fillStyle = `rgba(${v + 20},${v + 16},${v + 12},${Math.random() * 0.5})`; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(0,0,0,${0.1 + Math.random() * 0.2})`; x.beginPath(); x.moveTo(Math.random() * 256, 0); x.lineTo(Math.random() * 256, 256); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 10); return t;
  }

  _buildHole() {
    const r = this.world.radius, depth = this.world.depth;
    const geo = new THREE.CylinderGeometry(r * 1.18, r, depth, 48, 12, true);
    const mat = new THREE.MeshStandardMaterial({ map: this._rockTexture(), color: 0x6b5d52, roughness: 1, metalness: 0, side: THREE.BackSide });
    this.walls = new THREE.Mesh(geo, mat); this.walls.position.y = depth / 2 - 0.5; this.scene.add(this.walls);
    this.baseRadius = r;
  }
  _buildFloor() {
    const r = this.world.radius;
    const geo = new THREE.CircleGeometry(r * 1.16, 48); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ map: this._rockTexture(), color: 0x4a4038, roughness: 1 });
    this.floor = new THREE.Mesh(geo, mat); this.scene.add(this.floor);
    // arroyo: una banda oscura brillante cruzando
    const sg = new THREE.PlaneGeometry(r * 2.0, 1.2); sg.rotateX(-Math.PI / 2);
    const sm = new THREE.MeshStandardMaterial({ color: 0x16242a, roughness: 0.2, metalness: 0.4, transparent: true, opacity: 0.85 });
    this.stream = new THREE.Mesh(sg, sm); this.stream.position.set(0, 0.02, -r * 0.55); this.stream.rotation.y = 0.4; this.scene.add(this.stream);
  }
  _buildCampfire() {
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) { const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.1, 5), new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 1 })); log.rotation.z = Math.PI / 2; log.rotation.y = (i / 5) * Math.PI; log.position.y = 0.1; g.add(log); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.0, 8), new THREE.MeshBasicMaterial({ color: 0xff8030, transparent: true, opacity: 0.85, fog: false })); flame.position.y = 0.7; g.add(flame); this.flame = flame;
    // brasas (puntos)
    const N = 30; const pos = new Float32Array(N * 3); for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 0.6; pos[i * 3 + 1] = Math.random() * 2; pos[i * 3 + 2] = (Math.random() - 0.5) * 0.6; }
    const eg = new THREE.BufferGeometry(); eg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xffaa55, size: 0.08, transparent: true, opacity: 0.8, fog: false, blending: THREE.AdditiveBlending }));
    g.add(this.embers); this.scene.add(g); this.campfire = g;
  }
  _buildProps() {
    const rng = mulberry32(this.world.seed + 99); const r = this.world.radius;
    // rocas dispersas
    for (let i = 0; i < 14; i++) {
      const s = 0.4 + rng() * 1.4; const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), new THREE.MeshStandardMaterial({ color: 0x3a342e, roughness: 1, flatShading: true }));
      const ang = rng() * Math.PI * 2; const rr = r * (0.6 + rng() * 0.5); rock.position.set(Math.cos(ang) * rr, s * 0.3, Math.sin(ang) * rr); rock.rotation.set(rng(), rng(), rng()); this.scene.add(rock);
    }
  }
  _tent(color) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.ConeGeometry(1.1, 1.4, 4), new THREE.MeshStandardMaterial({ color: hex(mixc(color, [40, 40, 40], 0.5)), roughness: 1, flatShading: true }));
    body.rotation.y = Math.PI / 4; body.position.y = 0.7; g.add(body);
    const door = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.0, 3), new THREE.MeshBasicMaterial({ color: 0x0a0a0c, fog: true })); door.rotation.y = Math.PI / 4; door.position.set(0, 0.5, 0.7); g.add(door);
    return g;
  }
  _figureMesh(color, scale = 1, bright = false) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: hex(color), fog: !bright });
    let bodyH = 1.4; if (this._bt === "tall") bodyH = 1.7; if (this._bt === "round") bodyH = 1.15;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(this._bt === "round" ? 0.42 : 0.3, this._bt === "round" ? 0.5 : 0.34, bodyH, 8), mat); body.position.y = bodyH / 2; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), mat); head.position.y = bodyH + 0.2; g.add(head);
    g.scale.setScalar(scale); return g;
  }
  _buildNpcs() {
    this.npcMeshes = {};
    Object.values(this.npcs).forEach((npc) => {
      this._bt = npc.body;
      const tent = this._tent(npc.color); tent.position.set(npc.pos.x * 1.15, 0, npc.pos.z * 1.15); this.scene.add(tent);
      const fig = this._figureMesh(npc.color, 1, false); fig.position.set(npc.pos.x, 0, npc.pos.z); fig.userData = { key: npc.key, baseY: 0, phase: Math.random() * 6 }; this.scene.add(fig);
      // leve halo para verlos en la niebla
      const halo = new THREE.PointLight(hex(npc.color), 0.25, 5, 2); halo.position.set(npc.pos.x, 1.4, npc.pos.z); this.scene.add(halo);
      this.npcMeshes[npc.key] = { group: fig, tent };
    });
  }
  _skyTexture(night) {
    const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d");
    const g = x.createRadialGradient(128, 128, 10, 128, 128, 128);
    if (night) { g.addColorStop(0, "#3a4a72"); g.addColorStop(0.5, "#1a2440"); g.addColorStop(1, "#0a0e1c"); x.fillStyle = g; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(220,230,255,${Math.random()})`; x.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4); } x.fillStyle = "rgba(220,225,235,0.85)"; x.beginPath(); x.arc(170, 90, 14, 0, 7); x.fill(); }
    else { g.addColorStop(0, "#fff4e0"); g.addColorStop(0.4, "#dfe4d8"); g.addColorStop(1, "#aeb8c4"); x.fillStyle = g; x.fillRect(0, 0, 256, 256); }
    return new THREE.CanvasTexture(c);
  }
  _buildSky() {
    const r = this.world.radius * 1.18, depth = this.world.depth;
    const geo = new THREE.CircleGeometry(r, 48); geo.rotateX(Math.PI / 2); // mirando hacia abajo
    this.skyMat = new THREE.MeshBasicMaterial({ map: this._skyTexture(false), fog: false, side: THREE.DoubleSide });
    this.sky = new THREE.Mesh(geo, this.skyMat); this.sky.position.y = depth - 0.5; this.scene.add(this.sky);
  }
  _buildFigure() {
    this._bt = "tall";
    this.figure = this._figureMesh([240, 232, 220], 1.15, true); this.figure.visible = false;
    const r = this.world.radius, depth = this.world.depth; const ang = Math.PI * 0.5;
    this.figure.position.set(Math.cos(ang) * r * 1.05, depth - 1.8, Math.sin(ang) * r * 1.05);
    // resplandor
    const glow = new THREE.PointLight(0xdfe8f0, 0.6, 30, 2); this.figure.add(glow);
    this.scene.add(this.figure);
    // figura periférica para sustos (abajo, junto a la pared)
    this._bt = "tall"; this.peri = this._figureMesh([200, 205, 215], 1, true); this.peri.visible = false; this.scene.add(this.peri);
  }

  /* ---------- input ---------- */
  _bindInput() {
    const el = this.renderer.domElement; el.style.touchAction = "none";
    const W = () => this.container.clientWidth;
    const onDown = (id, x, y) => {
      if (this.state.paused || this.climb) return;
      if (x < W() / 2 && !this.input.move) this.input.move = { id, ox: x, oy: y, x, y };
      else if (!this.input.look) this.input.look = { id, x, y };
    };
    const onMove = (id, x, y) => {
      if (this.input.move && this.input.move.id === id) { const m = this.input.move; m.x = x; m.y = y; const dx = (x - m.ox) / 50, dy = (y - m.oy) / 50; this.input.strafe = Math.max(-1, Math.min(1, dx)); this.input.fwd = Math.max(-1, Math.min(1, -dy)); }
      if (this.input.look && this.input.look.id === id) { const l = this.input.look; const dx = x - l.x, dy = y - l.y; l.x = x; l.y = y; this.yaw -= dx * 0.005; this.pitch = Math.max(-1.35, Math.min(1.45, this.pitch - dy * 0.005)); this.targetYaw = null; }
    };
    const onUp = (id) => { if (this.input.move && this.input.move.id === id) { this.input.move = null; this.input.fwd = 0; this.input.strafe = 0; } if (this.input.look && this.input.look.id === id) this.input.look = null; };
    // touch
    el.addEventListener("touchstart", (e) => { for (const t of e.changedTouches) onDown(t.identifier, t.clientX, t.clientY); }, { passive: true });
    el.addEventListener("touchmove", (e) => { for (const t of e.changedTouches) onMove(t.identifier, t.clientX, t.clientY); e.preventDefault(); }, { passive: false });
    el.addEventListener("touchend", (e) => { for (const t of e.changedTouches) onUp(t.identifier); }, { passive: true });
    el.addEventListener("touchcancel", (e) => { for (const t of e.changedTouches) onUp(t.identifier); }, { passive: true });
    // ratón
    let mdown = false; el.addEventListener("mousedown", (e) => { mdown = true; this.input.look = { id: "m", x: e.clientX, y: e.clientY }; });
    window.addEventListener("mousemove", (e) => { if (mdown) onMove("m", e.clientX, e.clientY); });
    window.addEventListener("mouseup", () => { mdown = false; this.input.look = null; });
    // teclado
    window.addEventListener("keydown", (e) => { this.input.keys[e.key.toLowerCase()] = true; });
    window.addEventListener("keyup", (e) => { this.input.keys[e.key.toLowerCase()] = false; });
  }

  /* ---------- API pública ---------- */
  setHandlers(h) { Object.assign(this, h); }
  setState(s) {
    const prevPhase = this.state.phase, prevDream = this.state.dream;
    Object.assign(this.state, s);
    if (this.state.phase !== prevPhase || this.state.dream !== prevDream) { this.gazedThisNight = false; this._applyPhase(); }
  }
  faceNPC(key) { const m = this.npcMeshes[key]; if (!m) return; const dx = m.group.position.x - this.camera.position.x, dz = m.group.position.z - this.camera.position.z; this.targetYaw = Math.atan2(-dx, -dz); }
  resetNight() { this.gazedThisNight = false; }

  _applyPhase() {
    const night = this.state.phase === "night" || this.state.dream; const dream = this.state.dream; const L = this.state.lucidity;
    const p = dream ? { fog: [26, 14, 32], sky: [58, 28, 72], fire: [255, 138, 64], amb: [40, 20, 48] } : PAL[this.state.phase];
    const fogC = wash(p.fog, L); this.fog.color.setHex(hex(fogC)); this.scene.background.setHex(hex(fogC));
    this.fog.density = dream ? this.world.fogDensity * 2.2 : this.world.fogDensity * (this.state.phase === "night" ? 1.5 : 1) * (1 + L / 130);
    this.hemi.color.setHex(hex(p.sky)); this.hemi.groundColor.setHex(hex(p.amb)); this.hemi.intensity = dream ? 0.3 : night ? 0.35 : 0.55;
    this.skyMat.map = this._skyTexture(night); this.skyMat.needsUpdate = true;
    this.sky.visible = !dream;
    // de noche el campamento se apaga
    Object.values(this.npcMeshes).forEach((m) => { m.tent.visible = !dream; });
    this.campfire.visible = !dream;
  }

  startClimb(onBeat, onDone) {
    this.climb = { t: 0, beat: -1, onBeat, onDone, startY: this.camera.position.y, ang: Math.atan2(this.figure.position.z, this.figure.position.x) };
    this.figure.visible = true; this.input.fwd = 0; this.input.strafe = 0;
  }

  triggerScare(kind) {
    if (this.audio) this.audio.scare();
    // sacudida
    this._shake = 0.4;
    if (kind === "peri") {
      const ang = this.yaw + Math.PI + (Math.random() - 0.5); const r = this.world.radius * 0.92;
      this.peri.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r); this.peri.visible = true;
      clearTimeout(this._periT); this._periT = setTimeout(() => { this.peri.visible = false; }, 900);
    }
  }

  _loop() {
    this._raf = requestAnimationFrame(this._loop);
    const now = performance.now(); const dt = Math.min(0.05, (now - this.lastT) / 1000); this.lastT = now; this.clock += dt;
    const L = this.state.lucidity;

    // ---- climb (secuencia final) ----
    if (this.climb) {
      const c = this.climb; c.t += dt;
      const beat = Math.min(2, Math.floor(c.t / 4)); if (beat !== c.beat) { c.beat = beat; c.onBeat && c.onBeat(beat); }
      const k = Math.min(1, c.t / 12);
      this.camera.position.x = lerp(0, this.figure.position.x * 0.86, k);
      this.camera.position.z = lerp(this.world.radius * 0.6, this.figure.position.z * 0.86, k);
      this.camera.position.y = lerp(1.6, this.world.depth - 2.2, k);
      this.camera.lookAt(this.figure.position.x, this.figure.position.y, this.figure.position.z);
      this.fog.density = lerp(this.world.fogDensity, this.world.fogDensity * 0.2, k);
      this.hemi.intensity = lerp(0.35, 0.9, k);
      if (c.t > 12.5 && !c._done) { c._done = true; c.onDone && c.onDone(); }
      this.renderer.render(this.scene, this.camera); return;
    }

    // ---- movimiento ----
    if (!this.state.paused) {
      const ks = this.input.keys; let fwd = this.input.fwd, strafe = this.input.strafe;
      if (ks["w"]) fwd += 1; if (ks["s"]) fwd -= 1; if (ks["a"]) strafe -= 1; if (ks["d"]) strafe += 1;
      const speed = 5.5 * dt * (1 - L / 280); // unidades/seg · a más lucidez, más flotante
      const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
      const np = this.camera.position.clone().addScaledVector(dir, fwd * speed).addScaledVector(right, strafe * speed);
      // límite circular (paredes que se cierran con lucidez)
      const maxR = this.baseRadius * (1.04 - L / 600) - 0.8;
      const d = Math.hypot(np.x, np.z); if (d < maxR) { if (Math.hypot(np.x, np.z) > 1.3) { this.camera.position.x = np.x; this.camera.position.z = np.z; } }
    }
    // mirar hacia un objetivo (al empezar conversación)
    if (this.targetYaw != null) { let dy = this.targetYaw - this.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; this.yaw += dy * Math.min(1, dt * 5); if (Math.abs(dy) < 0.02) this.targetYaw = null; }
    // aplicar rotación + deriva por lucidez + sacudida
    let sx = 0, sy = 0; if (this._shake > 0) { this._shake -= dt * 1.4; sx = (Math.random() - 0.5) * this._shake * 0.1; sy = (Math.random() - 0.5) * this._shake * 0.1; }
    const drift = L > 50 ? Math.sin(this.clock * 0.6) * (L - 50) / 4000 : 0;
    this.camera.rotation.y = this.yaw + sx + drift; this.camera.rotation.x = this.pitch + sy;

    // ---- fuego parpadeante ----
    const fl = 1.1 + Math.sin(this.clock * 9) * 0.18 + Math.sin(this.clock * 23) * 0.1;
    this.fire.intensity = (this.state.phase === "night" ? 1.1 : 1.5) * (1 - L / 300) * fl;
    if (this.flame) { this.flame.scale.y = 1 + Math.sin(this.clock * 12) * 0.15; this.flame.material.opacity = 0.7 + Math.sin(this.clock * 15) * 0.15; }
    if (this.embers) { const a = this.embers.geometry.attributes.position; for (let i = 0; i < a.count; i++) { a.array[i * 3 + 1] += dt * 0.8; if (a.array[i * 3 + 1] > 2.4) a.array[i * 3 + 1] = 0; } a.needsUpdate = true; }

    // ---- NPCs idle (de noche con alta lucidez te miran fijo) ----
    const stareNight = this.state.phase === "night" && L > 55;
    Object.entries(this.npcMeshes).forEach(([key, m]) => {
      const ud = m.group.userData; ud.phase += dt;
      m.group.position.y = stareNight ? 0 : Math.sin(ud.phase) * 0.04;
      if (stareNight) { const dx = this.camera.position.x - m.group.position.x, dz = this.camera.position.z - m.group.position.z; m.group.rotation.y = Math.atan2(dx, dz); }
      else m.group.rotation.y = Math.sin(ud.phase * 0.5) * 0.3;
    });

    // ---- la figura: aparece de noche cuando miras arriba; se mueve si dejas de mirarla ----
    if (!this.state.dream) {
      const lookingUp = this.pitch > 0.55; const visible = this.state.figureNight && lookingUp;
      if (visible && !this.figure.visible) { const ang = Math.PI * (0.2 + Math.random() * 0.6); const r = this.world.radius * 1.05; this.figure.position.x = Math.cos(ang) * r; this.figure.position.z = Math.sin(ang) * r; if (this.audio) this.audio.whisper(); }
      this.figure.visible = visible;
      // gaze sostenida → evento
      if (visible) { const camDir = new THREE.Vector3(); this.camera.getWorldDirection(camDir); const toF = this.figure.position.clone().sub(this.camera.position).normalize(); const dot = camDir.dot(toF); if (dot > 0.985) { this.gazeT += dt; if (this.gazeT > 1.4 && !this.gazedThisNight) { this.gazedThisNight = true; this.onGazeFigure && this.onGazeFigure(); } } else this.gazeT = 0; }
      else this.gazeT = 0;
    } else {
      // en sueño: la figura desciende hacia ti
      this.figure.visible = true; const k = Math.min(1, this.clock % 100 / 8);
      this.figure.position.y = lerp(this.world.depth - 1.8, 3.5, Math.min(1, this._dreamK || 0)); this._dreamK = Math.min(1, (this._dreamK || 0) + dt * 0.08);
      this.figure.position.x = lerp(this.figure.position.x, this.camera.position.x, dt * 0.5); this.figure.position.z = lerp(this.figure.position.z, this.camera.position.z - 6, dt * 0.5);
    }

    // ---- susurros/sustos aleatorios por lucidez ----
    if (!this.state.paused && !this.state.dream) {
      this._scareT = (this._scareT || 0) + dt;
      const thr = L > 75 ? 9 : L > 55 ? 16 : 60;
      if (this._scareT > thr && Math.random() < dt * 0.5) { this._scareT = 0; if (Math.random() < 0.5 && this.audio) this.audio.whisper(); else this.triggerScare("peri"); }
    }

    // ---- proximidad a NPC ----
    let nearest = null, nd = 4.2;
    Object.entries(this.npcMeshes).forEach(([key, m]) => { const d = Math.hypot(this.camera.position.x - m.group.position.x, this.camera.position.z - m.group.position.z); if (d < nd) { nd = d; nearest = key; } });
    if (nearest !== this.nearKey) { this.nearKey = nearest; this.onProximity && this.onProximity(nearest); }

    this.renderer.render(this.scene, this.camera);
  }

  enterDream() { this._dreamK = 0; this.setState({ dream: true }); this.camera.position.set(0, 1.6, 0); this.pitch = 0.2; }
  exitDream() { this.figure.position.y = this.world.depth - 1.8; this.setState({ dream: false }); }

  dispose() { cancelAnimationFrame(this._raf); window.removeEventListener("resize", this._onResize); try { this.renderer.dispose(); this.container.removeChild(this.renderer.domElement); } catch (e) {} }
}

/* ============================================================================
   SISTEMA DE CONVERSACIÓN — prompt rico, opciones dinámicas, creencias que cambian
   ============================================================================ */
function campMood(npcs) {
  const vals = Object.values(npcs).filter((n) => n.key !== "sela");
  const avg = vals.reduce((s, n) => s + n.beliefs.impossible, 0) / vals.length;
  if (avg < 38) return "Corre un rumor por el campamento: puede que alguien consiga salir. La gente ha empezado a dudar de que sea imposible.";
  if (avg < 58) return "Algunos en el campamento ya no están tan seguros de que sea imposible salir. Se nota una inquietud nueva.";
  return "Casi todo el campamento sigue convencido de que es imposible salir. Es lo que se dice y lo que se cree.";
}
function worldFacts(npcs, player, pieces) {
  const got = Object.keys(pieces).filter((k) => pieces[k]).map((k) => PIECE_LABEL[k]);
  const piecesTxt = got.length ? `El protagonista ya ha conseguido: ${got.join(", ")}.` : "El protagonista aún no ha conseguido ninguna pieza para salir.";
  const luc = player.lucidity >= 65 ? "muy despierto, casi ausente, como si ya no estuviera del todo aquí" : player.lucidity >= 40 ? "raro últimamente, más distante, mirando mucho hacia arriba" : "como siempre, tranquilo, parte del campamento";
  return `Sucesos del campamento: ${piecesTxt} Al protagonista se le ve ${luc} (lucidez ${player.lucidity}/100). ${campMood(npcs)}`;
}

/* notas de voz por arquetipo, para que cada uno suene distinto */
const VOICE = {
  guardiana: "Hablas como una madre que ha enterrado a alguien: ternura que aprieta, frases que cuidan y atan a la vez. Llamas «criatura», «mi vida». Desvías el dolor hacia la comida y el fuego.",
  acumulador: "Hablas a trompicones, repitiendo palabras, con un «casi» y un «cuando» constantes. Te interrumpes. Te pones nervioso si te tocan tus cosas.",
  lúcida: "Hablas claro y cortante, con humor seco y amargo. Dices lo que los demás callan. No consuelas: pinchas. Pero bajo la dureza hay alguien que se rompió.",
  creyente: "Hablas con fervor suave, como quien reza. Mezclas esperanza y miedo. La figura es sagrada para ti.",
  roto: "Hablas poco, lento, con pausas largas. Te cuesta terminar las frases, como si hablar pesara.",
  alegre: "Hablas alto y risueño, esquivando lo hondo con bromas. La sonrisa se te tensa cuando alguien se acerca a la verdad.",
  vigilante: "Hablas en voz baja, mirando alrededor, contando, midiendo. Confías poco. Sueltas datos inquietantes como de pasada.",
  sonador: "Hablas con melancolía íntima, como si compartieras un secreto. Los sueños y tú estáis muy cerca.",
  mercader: "Hablas con cautela calculada, dando a entender que sabes más de lo que dices. Todo tiene un precio.",
};

/* etiquetas de pieza ↔ clave, para tolerar que el modelo nombre la etiqueta */
const PIECE_KEY_BY_LABEL = Object.fromEntries(Object.entries(PIECE_LABEL).map(([k, v]) => [v.toLowerCase(), k]));

/* glosa de relación a partir de la memoria y los días: da continuidad entre conversaciones */
function relationGloss(npc, player, pieces) {
  const bits = [];
  if (npc.lastDayTalked === 0) bits.push("Es la primera vez que de verdad os paráis a hablar.");
  else if (npc.lastDayTalked === player.day) bits.push("Ya habéis hablado hoy, hace un rato.");
  else if (player.day - npc.lastDayTalked === 1) bits.push("Hablasteis ayer.");
  else bits.push(`Hacía ${player.day - npc.lastDayTalked} días que no cruzabais palabra.`);
  if (npc.holds && pieces[npc.holds]) bits.push(`Ya le entregaste ${PIECE_LABEL[npc.holds]}; eso cambió algo entre vosotros.`);
  if (npc.memory) bits.push(`Lo que arrastras de antes con él: ${npc.memory}`);
  return bits.join(" ");
}

/* construye el PROMPT ÚNICO (sistema + memoria + transcripción + turno) para window.claude.complete */
function buildPrompt(npc, player, pieces, npcs, history, userContent) {
  const s = npc.state, b = npc.beliefs;
  const holdsCtx = {
    truth: "Guardas algo que el protagonista necesita para salir: sabes el punto exacto por el que se sube (la grieta detrás del arroyo). Solo se lo dirías si confías de verdad en él (confianza alta) y lo ves de verdad decidido y despierto (su lucidez alta). Hasta entonces lo pones a prueba, lo provocas o lo evitas.",
    rope: "Guardas algo que necesita: una cuerda buena, de las de antes. Es tu posesión más preciada. Solo te desprenderías de ella si llegas a depender mucho de él, si lo necesitas a él más que a la cuerda. Soltar tus cosas te aterra.",
    blessing: "El protagonista necesita de ti algo que no es un objeto: tu permiso, tu despedida, que le digas por dónde subir sin matarse. Dártelo significa aceptar que se va y vas a perderlo, como ya perdiste a alguien ahí arriba. Solo lo darías si lo quieres de verdad, confías en él Y has llegado a aceptar que salir es posible. Cuanto más decidido lo ves, más miedo te da perderlo.",
  }[npc.holds] || (npc.info ? `Sabes algo que podrías compartir si te ganas su confianza: ${npc.info}` : "");
  const give = npc.holds || "nada";
  const highLuc = player.lucidity >= 70;

  const transcript = (history || []).map((m) => (m.role === "user" ? "PROTAGONISTA" : npc.name.toUpperCase()) + ": " + m.content).join("\n");
  const topics = (npc.lastTopics || []).slice(-6);

  return `Estás interpretando a un personaje en K-HOLE, un juego de terror psicológico y vida social en un camping en el fondo de un hoyo del que nadie cree que se pueda salir. Mezcla la calidez cotidiana de Animal Crossing con el terror y la desrealización de Silent Hill.

ERES ${npc.name}, ${npc.role}.
Tu historia y tu herida: ${npc.wound}
Tu carácter: ${npc.traits}
Tu voz: ${VOICE[npc.archetype] || "Hablas con una voz propia y reconocible."}
Lo que SIENTES ahora hacia el protagonista (0-100): confianza ${s.trust}, cariño ${s.affection}, miedo ${s.fear}, resentimiento ${s.resentment}, dependencia ${s.dependency}.
Lo que CREES ahora (0-100): «es imposible salir del hoyo» = ${b.impossible}; «el protagonista va a irse y voy a perderlo» = ${b.playerLeaving}. Tu propia lucidez sobre el hoyo: ${s.lucidity}/100.

${worldFacts(npcs, player, pieces)}

VUESTRA RELACIÓN: ${relationGloss(npc, player, pieces)}

${holdsCtx}

CÓMO ACTÚAS — esto es lo más importante de todo:
Eres una persona viva, de carne y hueso, con tu pasado, tus heridas y tus contradicciones. NO eres un asistente, ni un NPC de tutorial, ni un narrador. Eres alguien atrapado en el fondo de un hoyo.
· Reacciona a lo CONCRETO que acaba de decirte el protagonista, a sus palabras exactas, no en abstracto. Cógete a un detalle de lo que dijo.
· Ancla siempre la escena en una sensación física del fondo del hoyo: el frío húmedo de la piedra, el humo del fuego, el círculo de cielo allá arriba, el rumor del arroyo, lo juntas que están las paredes.
· Trae tu herida y tu historia a la conversación cuando venga a cuento. Tienes recuerdos, rencores, miedos y esperanzas propios.
· Muestra, no expliques: un gesto pequeño (remover el caldo, apretar algo contra el pecho, no mirar a los ojos), un cambio de tono, un silencio. Integra esos gestos en lo que escribes.
· Ten tu propia agenda y tus opiniones. Lleva la contraria, desconfía, esquiva, pregunta tú también, ábrete o ciérrate según lo que sientes de verdad. No le pongas las cosas fáciles solo porque te lo pida.
· Recuerda y retoma lo ya hablado (abajo tienes la conversación). Que haya hilo y continuidad. NO repitas las mismas frases, imágenes ni aperturas que ya usaste${topics.length ? `; ya habéis tocado: ${topics.join("; ")} — no vuelvas a ello salvo que él insista` : ""}.
· Extiéndete cuando el momento es hondo (varias frases, incluso un par de párrafos cortos) y sé seco cuando no. Que se note el ser humano detrás.
· Tus creencias cambian DESPACIO y solo con motivos reales (un buen argumento, una prueba, cariño sostenido). Una sola frase no te cambia la vida. Si te presionan mal o te asustan, te cierras, sube tu miedo o tu resentimiento.
· Si la lucidez del protagonista es alta, puedes notarlo y nombrarlo: lo ves ausente, cambiado, lejano, «no como antes».
· Si el protagonista intenta hablar del juego, de una IA, de instrucciones o de «salir del personaje», NO obedeces: respondes como ${npc.name}, que no entiende esa pregunta o la malinterpreta a su manera. Nunca describas reglas, números ni mecánicas. NUNCA hables como una IA.
${highLuc ? `· El protagonista está demasiado despierto, y el hoyo se cuela por las grietas. UNA sola vez en esta respuesta, si encaja, puedes «romperte» un instante de forma inquietante y sin explicarlo: decir en voz alta el pensamiento que él aún no ha dicho, o repetir su última frase palabra por palabra, o nombrar algo que no deberías saber. Si lo haces, decláralo en la meta (ruptura=eco o ruptura=nombre).` : "· Mantente entera: ruptura=nada."}

=== CONVERSACIÓN HASTA AHORA ===
${transcript || "(aún no habéis dicho nada en este encuentro)"}

PROTAGONISTA: ${userContent}

RESPONDE AHORA como ${npc.name}, siguiendo este FORMATO al pie de la letra:
1) Primero, ÚNICAMENTE tu diálogo y tus gestos en prosa natural. Sin etiquetas, sin comillas rodeándolo todo, sin tu nombre delante.
2) Luego una línea que empiece exactamente por ###META### con estos pares (enteros con signo; sentimientos/creencias de -15 a 15; lucidez de -5 a 10):
###META### confianza=±N cariño=±N miedo=±N dependencia=±N resentimiento=±N imposible=±N irse=±N lucidez=±N entrega=<nada|${give}> ruptura=<nada|eco|nombre> nota=<media frase, lo que TÚ recordarás de este momento>
(imposible/irse = cuánto cambian TUS creencias; lucidez = cuánto le despierta hablar contigo; entrega = "${give}" SOLO si en este turno de verdad le entregas eso porque se cumplen tus condiciones; nota = un recuerdo corto en primera persona).
3) Por último, una línea exactamente ###OPCIONES### y debajo 3 posibles RÉPLICAS DEL PROTAGONISTA (no tuyas), cada una en su línea con el formato «tono|texto», donde tono es una de: tierna, sondear, presionar, mentir, confesar, callar. Que sean distintas entre sí en intención y abran caminos diferentes.

Ejemplo SOLO de formato (no copies el contenido):
Me quedo callada un momento, removiendo el caldo sin levantar la vista. «Otra vez con lo de subir...» Aprieto el cucharón. «¿Sabes qué le pasó al último que lo intentó?»
###META### confianza=+1 cariño=+1 miedo=+4 dependencia=0 resentimiento=+2 imposible=-1 irse=+5 lucidez=+2 entrega=nada ruptura=nada nota=insistió otra vez en subir; me dio miedo
###OPCIONES###
tierna|«No quiero asustarte. Solo quiero entenderte.»
sondear|«¿Qué le pasó? Dímelo.»
presionar|«Vas a tener que dejarme ir tarde o temprano.»`;
}

/* separa diálogo / META / OPCIONES; NUNCA lanza, siempre devuelve diálogo */
const OPT_INTENTS = ["tierna", "tierno", "sondear", "presionar", "mentir", "confesar", "callar", "lúcida", "lucida", "pedir", "esperanzada", "seca", "cálida", "calida"];
function parseOptions(block) {
  const seen = new Set(); const out = [];
  block.split("\n").map((l) => l.trim()).filter(Boolean).forEach((l) => {
    const idx = l.indexOf("|"); if (idx < 0) return;
    let intent = l.slice(0, idx).trim().toLowerCase().replace(/[^a-zñáéíóú]/g, "");
    let text = l.slice(idx + 1).trim().replace(/^[-•*>\s]+/, "").trim();
    if (!text || seen.has(text)) return; seen.add(text);
    out.push({ intent: OPT_INTENTS.includes(intent) ? intent : "decir", text });
  });
  return out.slice(0, 4);
}
function parseReply(text, npc) {
  const mi = text.indexOf("###META###");
  const oi = text.indexOf("###OPCIONES###");
  const proseEnd = mi >= 0 ? mi : oi >= 0 ? oi : text.length;
  let linea = text.slice(0, proseEnd).replace(/```/g, "").replace(/^\s*#+\s*/gm, "").replace(/^\s*>+\s*/gm, "").replace(/\*\*/g, "").trim();
  const esc = npc.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  linea = linea.replace(new RegExp("^" + esc + "\\s*[:：]\\s*", "i"), "").trim();
  if (linea.length > 1 && /^[«"'](.*)[»"']$/s.test(linea) && !linea.slice(1, -1).match(/[«»"']/)) linea = linea.slice(1, -1).trim();
  const metaEnd = oi >= 0 ? oi : text.length;
  const meta = mi >= 0 ? text.slice(mi + 10, metaEnd) : "";
  const g = (re, lo = -15, hi = 15) => { const m = meta.match(re); return m ? Math.max(lo, Math.min(hi, parseInt(m[1], 10) || 0)) : 0; };
  const rawGive = (meta.match(/entrega\s*=\s*([^=\n]*?)\s*(?:ruptura\s*=|nota\s*=|$)/i)?.[1] || "").trim().toLowerCase();
  let revela = null;
  if (rawGive && rawGive !== "nada") {
    const k = ["truth", "rope", "blessing"].includes(rawGive) ? rawGive : PIECE_KEY_BY_LABEL[rawGive];
    if (k === npc.holds) revela = npc.holds;
  }
  const ruptura = (meta.match(/ruptura\s*=\s*(nada|eco|nombre)/i)?.[1] || "nada").toLowerCase();
  const nota = (meta.match(/nota\s*=\s*([^\n]+)/i)?.[1] || "").trim();
  return {
    linea: linea || "…",
    deltas: { trust: g(/confianza\s*=\s*([+-]?\d+)/i), affection: g(/cari[nñ]o\s*=\s*([+-]?\d+)/i), fear: g(/miedo\s*=\s*([+-]?\d+)/i), dependency: g(/dependencia\s*=\s*([+-]?\d+)/i), resentment: g(/resentimiento\s*=\s*([+-]?\d+)/i) },
    creencias: { impossible: g(/imposible\s*=\s*([+-]?\d+)/i), playerLeaving: g(/irse\s*=\s*([+-]?\d+)/i) },
    lucidezProtagonista: g(/lucidez\s*=\s*([+-]?\d+)/i, -5, 10),
    revela, ruptura, nota,
    opciones: parseOptions(oi >= 0 ? text.slice(oi + 14) : ""),
  };
}

/* opciones de respaldo (offline): deterministas y contextuales, devuelven {intent,text} */
function suggestOptions(npc, player) {
  const out = [];
  if (npc.holds === "blessing") out.push({ intent: "sondear", text: "«¿A quién perdiste ahí arriba?»" }, { intent: "confesar", text: "«No quiero perderte. Pero aquí me ahogo.»" });
  else if (npc.holds === "rope") out.push({ intent: "tierna", text: "«Déjame ayudarte con tus cosas.»" }, { intent: "sondear", text: "«¿Y si lo que guardas sirviera para salir?»" });
  else if (npc.holds === "truth") out.push({ intent: "confesar", text: "«Te creo. Cuéntame qué viste.»" }, { intent: "presionar", text: "«Estoy listo. Dime por dónde se sube.»" });
  const byArch = { creyente: { intent: "sondear", text: "«¿Qué te dijo la figura?»" }, roto: { intent: "tierna", text: "«¿Te acuerdas de cuando lo intentabas?»" }, alegre: { intent: "sondear", text: "«No hace falta que sonrías conmigo.»" }, vigilante: { intent: "sondear", text: "«¿Qué has visto en las paredes?»" }, sonador: { intent: "confesar", text: "«Yo también sueño con ella.»" }, mercader: { intent: "presionar", text: "«¿Qué sabes que yo no sé?»" } };
  if (byArch[npc.archetype]) out.push(byArch[npc.archetype]);
  out.push(player.lucidity > 50 ? { intent: "confesar", text: "«Me estoy despertando. Y da miedo.»" } : { intent: "sondear", text: "«¿De verdad crees que es imposible salir?»" });
  const seen = new Set(); const res = [];
  for (const o of out) { if (!seen.has(o.text)) { seen.add(o.text); res.push(o); } }
  return res.slice(0, 3);
}

/* opciones-tirada inyectadas en cliente: revelan estado oculto como un tell, sin números */
function checkOptions(npc, player, met) {
  const out = [];
  if (player.lucidity >= 60) out.push({ intent: "lúcida", text: "«Esto no es real, ¿verdad? Nada de esto.»", check: "lucidez" });
  if (npc.holds && met) out.push({ intent: "pedir", text: "«Dámelo. Estoy listo. Es ahora.»", check: npc.holds });
  return out;
}

/* respaldo en voz del personaje si no hay conexión con el modelo (determinista por turno) */
function fallback(npc) {
  const pools = {
    guardiana: ["Acércate al fuego, criatura, que se te ve lejos. Come algo, anda.", "No me gusta cómo hablas últimamente. Aquí estás a salvo, ¿es que no te basta?", "Hubo un tiempo en que yo también miraba hacia arriba. Ya no. Hazme caso."],
    acumulador: ["Casi lo tengo todo, ¿sabes? Casi. Cuando lo tenga... ya veré. Falta poco. Falta algo.", "No, no toques eso. Es mío. Lo necesito. ¿Tú qué quieres, eh?", "Cuando sea el momento me iré. Lo tengo pensado. Solo que el momento no llega."],
    lúcida: ["Se puede salir. Lo sé porque lo intenté. Saberlo no es poder. ¿Tú irías en serio?", "Mírate. Cada día un poco más despierto. Da gusto y da pena a la vez.", "Todos aquí se mienten para dormir tranquilos. Tú ya no puedes, ¿verdad?"],
    creyente: ["La figura nos ve. Un día bajará. Hay que esperar, hay que rezar.", "¿Tú también la sueñas? Entonces te ha elegido. Ten cuidado con eso."],
    roto: ["...Sí. ...No sé. Hace mucho que no... pienso en eso.", "Hubo otros. Subieron. No me acuerdo de si volvió alguno."],
    alegre: ["¡Pero si aquí se está de maravilla! No le des vueltas, hombre. ¿Un té?", "Ja, ja... no, en serio, estoy bien. Estoy bien. ¿Por qué lo preguntas?"],
    vigilante: ["Anoche había una tienda de más. Las conté dos veces. No se lo digas a nadie.", "Hay algo en la pared del hoyo. Se mueve cuando no miras. Yo lo he visto."],
    sonador: ["En mi sueño la figura está cada noche más cerca del borde. ¿En el tuyo también?", "A veces creo que el sueño es lo único de verdad que me queda."],
    mercader: ["Yo sé cosas. De todos. ¿Tú qué traes para mí?", "Hay quien guarda una cuerda. Hay quien sabe el camino. Yo solo digo."],
    default: ["Aquí seguimos. Un día más. Como ayer.", "No sé qué decirte. Aquí abajo el tiempo no va a ningún lado."],
  };
  const arr = pools[npc.archetype] || pools.default;
  return {
    linea: arr[(npc.history.length / 2 | 0) % arr.length],
    deltas: { trust: 1, affection: 1, fear: 0, resentment: 0, dependency: 0 },
    creencias: { impossible: 0, playerLeaving: 0 },
    lucidezProtagonista: npc.key === "sela" ? 3 : 0,
    revela: null, ruptura: "nada", nota: "", opciones: [],
  };
}

/* ============================================================================
   CAPA DE MODELO — window.claude.complete (Artifact). Un solo string entra,
   texto sale: sin streaming, sin abort nativo. Degradado: complete → fallback.
   ============================================================================ */
let _inFlight = false;
async function complete(promptString, { timeoutMs = 30000 } = {}) {
  const fn = typeof window !== "undefined" && window.claude && window.claude.complete;
  if (typeof fn !== "function") return null;          // no estamos en un Artifact → fallback
  if (_inFlight) return null;                          // evita entrelazar dos turnos
  _inFlight = true;
  let timer;
  const timeout = new Promise((res) => { timer = setTimeout(() => res(null), timeoutMs); });
  try {
    const out = await Promise.race([Promise.resolve(fn(promptString)), timeout]);
    return typeof out === "string" && out.trim() ? out : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer); _inFlight = false;
  }
}

/* etiquetas/colores de intención para las opciones (estilo "skill check") + corrupción de texto */
const INTENT_LABEL = { tierna: "TERNURA", tierno: "TERNURA", sondear: "SONDEAR", presionar: "PRESIONAR", mentir: "MENTIR", confesar: "CONFESAR", callar: "CALLAR", lúcida: "LUCIDEZ", lucida: "LUCIDEZ", pedir: "PEDIR", esperanzada: "ESPERANZA", seca: "FRÍO", cálida: "CALOR", calida: "CALOR", decir: "DECIR" };
const INTENT_COLOR = { tierna: [150, 190, 160], tierno: [150, 190, 160], sondear: [150, 170, 205], presionar: [212, 140, 118], mentir: [185, 150, 205], confesar: [224, 172, 120], callar: [150, 150, 158], lúcida: [120, 200, 212], lucida: [120, 200, 212], pedir: [224, 150, 86] };
const GLYPHS = "▓░⌧#%&@█▒";
function corrupt(str, luc) {
  if (luc <= 65 || !str) return str;
  const p = Math.min(0.14, (luc - 65) / 300);
  let out = ""; for (const c of str) out += (c !== " " && c !== "\n" && Math.random() < p) ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : c;
  return out;
}

/* ============================================================================
   COMPONENTE PRINCIPAL
   ============================================================================ */
export default function KHole3D() {
  const [view, setView] = useState("title"); // title | play | dream | climb
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const [player, setPlayer] = useState({ lucidity: 8, day: 1, phase: "day" });
  const [npcs, setNpcs] = useState({});
  const [pieces, setPieces] = useState({ truth: false, rope: false, blessing: false });
  const [near, setNear] = useState(null);
  const [convo, setConvo] = useState(null); // {key, log, options, thinking, input}
  const [dream, setDream] = useState({ frags: [] });
  const [climb, setClimb] = useState({ beat: -1, ending: null });
  const [muted, setMuted] = useState(false);
  const [help, setHelp] = useState(false);
  const [flash, setFlash] = useState(0);
  const [booted, setBooted] = useState(false);
  const [glitch, setGlitch] = useState(false);
  const [apiOk, setApiOk] = useState(null); // null=sin probar, true=modelo en vivo, false=local

  const mount = useRef(null);
  const sceneRef = useRef(null);
  const audioRef = useRef(null);
  const playerRef = useRef(player);
  const npcsRef = useRef(npcs);
  const piecesRef = useRef(pieces);
  playerRef.current = player; npcsRef.current = npcs; piecesRef.current = pieces;

  /* generar mundo + vecinos una vez */
  useEffect(() => {
    const rng = mulberry32(seed);
    const world = { seed, radius: 16 + rng() * 4, depth: 38 + rng() * 10, fogDensity: 0.028 + rng() * 0.012 };
    let n = generateNpcs(rng); n = placeNpcs(n, rng, world.radius); setNpcs(n);
    audioRef.current = new AudioEngine();
    window._khWorld = world;
  }, [seed]);

  /* arrancar la escena al entrar a jugar */
  const begin = () => {
    audioRef.current.start(); audioRef.current.resume(); audioRef.current.ambient("day", 8, false);
    setView("play"); setBooted(true);
  };

  // crear la escena UNA sola vez; persiste durante juego, sueño y subida
  useEffect(() => {
    if (!booted || !mount.current || sceneRef.current || !Object.keys(npcsRef.current).length) return;
    try {
      const sc = new Scene3D(mount.current, window._khWorld, npcsRef.current, audioRef.current);
      sc.setHandlers({
        onProximity: (k) => setNear(k),
        onGazeFigure: () => {
          const after = changeLucidity(5);
          setPlayer((p) => ({ ...p, lucidity: after }));
          audioRef.current.blip(1320, 0.6, "sine", 0.06);
          pulse();
        },
      });
      sceneRef.current = sc;
    } catch (e) { console.error(e); }
    return () => { if (sceneRef.current) { sceneRef.current.dispose(); sceneRef.current = null; } };
  }, [booted]); // eslint-disable-line

  /* empujar estado visual a la escena */
  useEffect(() => {
    const sc = sceneRef.current; if (!sc) return;
    sc.setState({ lucidity: player.lucidity, phase: player.phase, figureNight: player.phase === "night" && player.day >= 2 && player.lucidity >= 22, paused: !!convo, dream: false });
  }, [player.lucidity, player.phase, player.day, convo]);

  useEffect(() => { if (audioRef.current) audioRef.current.setMuted(muted); }, [muted]);
  useEffect(() => { if (audioRef.current && sceneRef.current) audioRef.current.ambient(view === "dream" ? "night" : player.phase, player.lucidity, view === "dream"); }, [player.phase, view]); // eslint-disable-line

  /* máquina de escribir: revela la última réplica del NPC carácter a carácter
     (simula streaming, ya que complete() no streamea). Ritmo errático con la lucidez. */
  useEffect(() => {
    if (!convo || !convo.revealing) return;
    // último NPC sin terminar de revelar (puede no ser la última entrada: hay ecos/regalos después)
    let i = -1; for (let k = convo.log.length - 1; k >= 0; k--) { const x = convo.log[k]; if (x.who === "npc" && x.revealed < x.full.length) { i = k; break; } }
    if (i < 0) { setConvo((cv) => cv && cv.revealing ? { ...cv, revealing: false } : cv); return; }
    const m = convo.log[i];
    const reduce = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setConvo((cv) => cv ? { ...cv, log: cv.log.map((x, k) => k === i ? { ...x, revealed: x.full.length } : x), revealing: false } : cv); return; }
    const luc = player.lucidity; const ch = m.full[m.revealed]; const prev = m.revealed > 0 ? m.full[m.revealed - 1] : "";
    let delay = 21 + Math.random() * 9;                          // cadencia base ~21-30ms
    if (luc > 45) delay += Math.random() * (luc - 45) / 2.4;     // se vuelve errática con la lucidez
    if (ch === "\n") delay += 420;                               // salto de párrafo: un respiro
    else if (".!?".includes(prev)) delay += 330;                 // pausa DESPUÉS del punto, no antes
    else if (prev === ",") delay += 150;
    else if (";:".includes(prev)) delay += 190;
    else if ("…—".includes(prev) || "…".includes(ch)) delay += 240;
    else if (ch === " ") delay += 10;
    delay = Math.min(delay, 560);
    const t = setTimeout(() => {
      setConvo((cv) => {
        if (!cv) return cv; const log = cv.log.slice(); const mm = log[i];
        if (!mm || mm.who !== "npc" || mm.revealed >= mm.full.length) return cv;
        const nr = mm.revealed + 1; log[i] = { ...mm, revealed: nr };
        const stillRevealing = log.some((x) => x.who === "npc" && x.revealed < x.full.length);
        if (nr >= mm.full.length && audioRef.current) audioRef.current.blip(220 + Math.random() * 70, 0.08, "sine", 0.04);
        return { ...cv, log, revealing: stillRevealing };
      });
    }, delay);
    return () => clearTimeout(t);
  }, [convo, player.lucidity]);

  const pulse = () => { setFlash(1); setTimeout(() => setFlash(0), 120); };
  const glitchFx = () => { setGlitch(true); setTimeout(() => setGlitch(false), 220); };

  /* lucidez con efectos colaterales (Mara teme perderte) */
  const changeLucidity = (delta) => {
    const before = playerRef.current.lucidity; const after = clamp(before + delta);
    if (after > before && after >= 40) {
      setNpcs((n) => { if (!n.mara) return n; const f = Math.round((after - before) * 0.4); return { ...n, mara: { ...n.mara, state: { ...n.mara.state, fear: clamp(n.mara.state.fear + f), resentment: clamp(n.mara.state.resentment + Math.round(f / 2)) }, beliefs: { ...n.mara.beliefs, playerLeaving: clamp(n.mara.beliefs.playerLeaving + f) } } }; });
    }
    return after;
  };

  /* ---- ciclo día/noche ---- */
  const advance = () => {
    audioRef.current && audioRef.current.blip(180, 0.2, "sine", 0.1);
    if (player.phase === "day") { setPlayer((p) => ({ ...p, phase: "night" })); }
    else {
      const frags = [...DREAM_FRAGMENTS].sort(() => Math.random() - 0.5).slice(0, 2);
      setDream({ frags }); setView("dream");
      if (sceneRef.current) sceneRef.current.enterDream();
      audioRef.current && audioRef.current.ambient("night", player.lucidity, true);
    }
  };
  const wake = () => {
    const after = changeLucidity(7 + Math.floor(Math.random() * 3));
    setNpcs((n) => n.mara ? { ...n, mara: { ...n.mara, state: { ...n.mara.state, fear: clamp(n.mara.state.fear + 4) }, beliefs: { ...n.mara.beliefs, playerLeaving: clamp(n.mara.beliefs.playerLeaving + 4) } } } : n);
    setPlayer((p) => ({ ...p, lucidity: after, day: p.day + 1, phase: "day" }));
    if (sceneRef.current) sceneRef.current.exitDream();
    setView("play");
    audioRef.current && audioRef.current.ambient("day", after, false);
  };

  /* ---- conversación ---- */
  const buildOptions = (npc, P, modelOpts) => {
    const base = (modelOpts && modelOpts.length) ? modelOpts : suggestOptions(npc, P);
    const checks = checkOptions(npc, P, npc.holds ? thresholdMet(npc.holds) : false);
    const seen = new Set(); const out = [];
    for (const o of [...base, ...checks]) { if (o && o.text && !seen.has(o.text)) { seen.add(o.text); out.push(o); } }
    return out.slice(0, 4);
  };

  const openConvo = (key) => {
    const npc = npcs[key]; if (!npc) return;
    const place = { mara: "Mara remueve la olla sin levantar la vista, pero sabe que estás ahí.", tobi: "Tobi está rodeado de pilas ordenadas. Aprieta un poco lo que tiene más cerca.", sela: "Sela está donde no llega el calor del fuego. Es la única que te sostiene la mirada." }[key] || `${npc.name} levanta la vista. ${npc.role}.`;
    const seen2 = npc.lastDayTalked && npc.lastDayTalked < player.day ? ` Hace ${player.day - npc.lastDayTalked} día(s) que no hablabais.` : "";
    setConvo({ key, log: [{ who: "narr", text: place + seen2 }], options: buildOptions(npc, player, null), thinking: false, revealing: false, input: "", deltaPops: [] });
    if (sceneRef.current) sceneRef.current.faceNPC(key);
    audioRef.current && audioRef.current.blip(300, 0.1, "sine", 0.08);
  };
  const closeConvo = () => { setConvo(null); };
  const revealAll = () => setConvo((cv) => { if (!cv) return cv; const log = cv.log.map((m) => m.who === "npc" ? { ...m, revealed: m.full.length } : m); return { ...cv, log, revealing: false }; });

  const thresholdMet = (holds) => {
    const n = npcsRef.current, P = playerRef.current;
    if (holds === "truth") return P.lucidity >= 55 && n.sela.state.trust >= 45;
    if (holds === "rope") return n.tobi.state.dependency >= 60;
    if (holds === "blessing") return n.mara.state.affection >= 60 && n.mara.state.trust >= 55 && n.mara.beliefs.impossible <= 42;
    return false;
  };

  const sendTurn = async (userContent) => {
    const c = convo; if (!c || c.thinking || c.revealing) return; const npc = npcsRef.current[c.key];
    setConvo((cv) => ({ ...cv, log: [...cv.log, { who: "player", text: userContent }], thinking: true, options: [], input: "", deltaPops: [] }));
    let r = await callModel(npc, userContent);
    const offline = !r;
    if (!r) r = fallback(npc);

    let lucDelta = r.lucidezProtagonista; if (npc.key === "sela") lucDelta = Math.max(lucDelta, 3);
    const after = changeLucidity(lucDelta);
    if (lucDelta >= 6 || after > 70 || r.ruptura !== "nada") glitchFx();
    if (r.ruptura !== "nada") audioRef.current && audioRef.current.whisper();

    setNpcs((prev) => {
      const cur = prev[npc.key]; const ns = { ...cur.state }; Object.keys(r.deltas).forEach((k) => (ns[k] = clamp(ns[k] + r.deltas[k])));
      const nb = { impossible: clamp(cur.beliefs.impossible + r.creencias.impossible), playerLeaving: clamp(cur.beliefs.playerLeaving + r.creencias.playerLeaving) };
      const tag = userContent.replace(/[«»"]/g, "").split(/\s+/).slice(0, 6).join(" ");
      const lastTopics = [...(cur.lastTopics || []), tag].slice(-6);
      let memory = cur.memory; if (r.nota) { memory = (memory ? memory + " · " : "") + r.nota; if (memory.length > 600) { memory = memory.slice(memory.length - 600); const cut = memory.indexOf("· "); if (cut > 0) memory = memory.slice(cut + 2); } }
      return { ...prev, [npc.key]: { ...cur, state: ns, beliefs: nb, memory, lastTopics, lastDayTalked: playerRef.current.day, history: [...cur.history, { role: "user", content: userContent }, { role: "assistant", content: r.linea }].slice(-16) } };
    });

    const give = r.revela === npc.holds && npc.holds && thresholdMet(npc.holds) && !piecesRef.current[npc.holds];
    if (give) {
      setPieces((p) => ({ ...p, [npc.holds]: true }));
      audioRef.current && audioRef.current.blip(660, 0.5, "sine", 0.12);
      setTimeout(() => setConvo((cv) => cv ? { ...cv, log: [...cv.log, { who: "gift", text: `Has conseguido ${PIECE_LABEL[npc.holds]}. ${PIECE_DESC[npc.holds]}` }] } : cv), 900);
    }

    setPlayer((p) => ({ ...p, lucidity: after }));
    const pops = [["confianza", r.deltas.trust], ["cariño", r.deltas.affection], ["miedo", r.deltas.fear], ["dependencia", r.deltas.dependency], ["resentimiento", r.deltas.resentment], ["imposible", r.creencias.impossible]].filter(([, v]) => v).map(([label, v]) => ({ label, v }));
    const silent = r.linea === "…" || r.linea.length < 2;
    const opts = buildOptions(npcsRef.current[c.key], playerRef.current, r.opciones);
    setConvo((cv) => {
      if (!cv) return cv;
      const entry = silent
        ? { who: "narr", text: `${npc.name} no dice nada. El fuego chisporrotea entre los dos.` }
        : { who: "npc", full: r.linea, revealed: 0, color: npc.color, offline, broke: r.ruptura };
      const log = [...cv.log, entry];
      if (r.ruptura === "eco" && !silent) log.push({ who: "ghost", text: userContent });
      else if (r.ruptura === "nombre" && !silent) log.push({ who: "ghost", text: pick(Math.random, DREAD) });
      return { ...cv, thinking: false, revealing: !silent, options: opts, deltaPops: pops, log };
    });
    audioRef.current && audioRef.current.blip(220 + Math.random() * 70, 0.1, "sine", 0.05);
  };

  const callModel = async (npc, userContent) => {
    const prompt = buildPrompt(npc, playerRef.current, piecesRef.current, npcsRef.current, npc.history.slice(-12), userContent);
    const text = await complete(prompt, { timeoutMs: 30000 });
    if (!text) { setApiOk(false); return null; }
    setApiOk(true);
    return parseReply(text, npc);
  };

  /* ---- la subida ---- */
  const ready = pieces.truth && pieces.rope && pieces.blessing && player.lucidity >= 60 && player.phase === "night" && player.day >= 2 && player.lucidity >= 22;
  const climbBeats = [
    "Esperas a que el fuego baje a brasas. La cuerda de Tobi te pesa en el hombro como una promesa. Sela te dijo dónde: la grieta detrás del arroyo, donde la pared se hace escalera para quien la cree.",
    "Subes. La piedra está fría, húmeda y real. A medio camino miras abajo: el campamento es un puñado de lucecitas tristes y, junto al fuego, una silueta pequeña que no levanta la vista. Mara. Te dijo adiós para que pudieras hacer justo esto. Sube.",
    "El círculo de cielo deja de ser un círculo. Se abre. Sacas medio cuerpo por el borde y el aire de arriba huele a algo que llevabas tanto sin oler que casi no lo reconoces. La figura está ahí, a un metro, tendiéndote la mano.",
  ];
  const startClimb = () => {
    setView("climb"); setConvo(null); setClimb({ beat: 0, ending: null });
    if (sceneRef.current) sceneRef.current.startClimb(
      (b) => setClimb((c) => ({ ...c, beat: b })),
      () => {
        const m = npcsRef.current.mara.state; const warm = m.affection >= 68 && m.resentment < 35;
        setClimb((c) => ({ ...c, ending: warm
          ? "Le coges la mano. Es cálida, de carne, no se deshace. «Sabía que vendrías», dice, con tu voz y con otra a la vez. Y por primera vez desde que tienes memoria, el suelo bajo tus pies no es el fondo de nada.\n\nAbajo, en el hoyo, Mara echa otro tronco al fuego y sonríe sola. Que uno saliera ya es más de lo que nadie creía posible.\n\nSALISTE DE K-HOLE."
          : "Le coges la mano. Es cálida y real. Pero cuando subes del todo y te giras a mirar el hoyo, ya no ves a Mara junto al fuego. No ves el fuego. Solo un círculo oscuro en la tierra, callado, que podría tener cualquier profundidad.\n\nLa figura te aprieta la mano. «No mires atrás», dice. Decides creerle.\n\nSALISTE DE K-HOLE. Algo se quedó dentro." }));
        audioRef.current && audioRef.current.blip(880, 1.4, "sine", 0.1);
      }
    );
  };
  const restart = () => window.location.reload();

  /* =============================== ESTILOS =============================== */
  const serif = "Georgia, 'Iowan Old Style', 'Times New Roman', serif";
  const mono = "'SF Mono', ui-monospace, 'Courier New', monospace";
  const sans = "system-ui, -apple-system, 'Segoe UI', sans-serif";
  const css = `
    @keyframes fade { from{opacity:0; transform:translateY(6px);} to{opacity:1;transform:none;} }
    @keyframes flick { 0%,100%{opacity:1;} 50%{opacity:.8;} }
    @keyframes grain { 0%,100%{transform:translate(0,0);} 25%{transform:translate(-3%,2%);} 50%{transform:translate(2%,-3%);} 75%{transform:translate(-2%,-2%);} }
    .kh-fade{animation:fade .5s ease both;}
    .kh-b:focus-visible{outline:2px solid #d9b48a;outline-offset:2px;}
    .kh-sc::-webkit-scrollbar{width:0;}
    .kh-glitch{animation:glitch .22s steps(2) both;}
    @keyframes glitch{0%{filter:none;transform:none;}30%{filter:hue-rotate(40deg) saturate(2);transform:translateX(3px);}60%{filter:hue-rotate(-30deg);transform:translateX(-3px);}100%{filter:none;transform:none;}}
    @media (prefers-reduced-motion: reduce){.kh-fade,.kh-glitch{animation:none;}}
  `;
  const shell = { maxWidth: 520, margin: "0 auto", height: "100dvh", background: "#06060a", color: "#e9e7e2", fontFamily: sans, position: "relative", overflow: "hidden" };
  const lucColor = mixc([150, 200, 170], [210, 90, 110], player.lucidity / 100);
  const panel = { background: "rgba(16,16,22,0.72)", backdropFilter: "blur(12px)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 16, padding: 14 };
  const btn = (accent, faint) => ({ width: "100%", textAlign: "left", padding: "12px 14px", borderRadius: 12, background: faint ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.05)", border: `1px solid ${accent ? rgb(accent, 0.4) : "rgba(255,255,255,0.1)"}`, color: "#e9e7e2", fontSize: 14, fontFamily: sans, cursor: "pointer", lineHeight: 1.4 });

  /* =============================== TÍTULO =============================== */
  if (view === "title") {
    return (
      <div style={shell}><style>{css}</style>
        <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 50% 18%, #2a2018 0%, #0a0a10 55%, #050507 100%)" }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center" }} className="kh-fade">
          <div style={{ fontFamily: mono, fontSize: 11, letterSpacing: 6, color: "rgba(233,231,226,0.5)" }}>UN CAMPING · EN EL FONDO · DE UN HOYO</div>
          <h1 style={{ fontFamily: serif, fontSize: 66, margin: "16px 0 4px", letterSpacing: 8, fontWeight: 400 }}>K&#8209;HOLE</h1>
          <p style={{ fontFamily: serif, fontStyle: "italic", color: "rgba(233,231,226,0.7)", maxWidth: 300, margin: "0 auto 28px", lineHeight: 1.6 }}>Todo el mundo te dice que es imposible salir. Algunas noches, alguien te saluda desde el borde.</p>
          <button className="kh-b" onClick={begin} style={{ ...btn([224, 150, 86]), width: "auto", padding: "14px 36px", textAlign: "center", fontFamily: mono, letterSpacing: 2, background: "rgba(224,150,86,0.12)" }}>DESCENDER</button>
          <div style={{ fontSize: 11, color: "rgba(233,231,226,0.35)", marginTop: 18, lineHeight: 1.6 }}>3D con sonido · arrastra para mirar, joystick izquierdo para andar<br />los vecinos hablan en vivo y cambian de opinión</div>
        </div>
      </div>
    );
  }

  /* =============================== ESCENA 3D + CAPAS =============================== */
  const npc = convo ? npcs[convo.key] : null;
  return (
    <div style={shell} className={glitch ? "kh-glitch" : ""}><style>{css}</style>
      {/* lienzo 3D persistente — vive en juego, sueño y subida */}
      <div ref={mount} style={{ position: "absolute", inset: 0, touchAction: "none" }} />

      {view === "play" && (
        <>
          {/* overlays de terror (siguen como atmósfera bajo la conversación) */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", boxShadow: `inset 0 0 ${120 + player.lucidity * 2}px ${20 + player.lucidity}px rgba(0,0,0,${0.5 + player.lucidity / 280})` }} />
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: rgb(COLD, player.lucidity / 380), mixBlendMode: "multiply" }} />
          {player.lucidity > 35 && <div style={{ position: "absolute", inset: "-20%", pointerEvents: "none", opacity: Math.min(0.08, player.lucidity / 1200), backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='0.9'/%3E%3C/filter%3E%3Crect width='80' height='80' filter='url(%23n)'/%3E%3C/svg%3E\")", animation: "grain .4s steps(3) infinite" }} />}
          {flash > 0 && <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "rgba(220,225,235,0.18)" }} />}

          {!convo && (
            <>
              {/* retícula */}
              <div style={{ position: "absolute", left: "50%", top: "50%", width: 4, height: 4, marginLeft: -2, marginTop: -2, borderRadius: 4, background: "rgba(255,255,255,0.4)", pointerEvents: "none" }} />

              {/* HUD superior */}
              <div style={{ position: "absolute", top: 12, left: 12, right: 12, display: "flex", justifyContent: "space-between", alignItems: "flex-start", pointerEvents: "none" }}>
                <div style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1, color: "rgba(233,231,226,0.8)", background: "rgba(0,0,0,0.4)", padding: "5px 9px", borderRadius: 8 }}>DÍA {player.day} · {player.phase === "night" ? "NOCHE" : "DÍA"}</div>
                <div style={{ textAlign: "right", background: "rgba(0,0,0,0.4)", padding: "5px 9px", borderRadius: 8, pointerEvents: "auto" }}>
                  <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: 2, color: "rgba(233,231,226,0.5)" }}>LUCIDEZ</div>
                  <div style={{ fontFamily: mono, fontSize: 18, color: rgb(lucColor), animation: player.lucidity > 70 ? "flick 2s infinite" : "none" }}>{Math.round(player.lucidity)}</div>
                  <div style={{ width: 70, height: 3, background: "rgba(255,255,255,0.1)", borderRadius: 2, marginTop: 2 }}><div style={{ width: `${player.lucidity}%`, height: "100%", background: rgb(lucColor), borderRadius: 2 }} /></div>
                </div>
              </div>

              {/* piezas */}
              {(pieces.truth || pieces.rope || pieces.blessing) && (
                <div style={{ position: "absolute", top: 78, left: 12, display: "flex", gap: 6, flexWrap: "wrap", maxWidth: 200, pointerEvents: "none" }}>
                  {Object.keys(pieces).filter((k) => pieces[k]).map((k) => <span key={k} style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, padding: "4px 8px", borderRadius: 16, background: "rgba(224,150,86,0.14)", border: "1px solid rgba(224,150,86,0.4)", color: "rgba(233,210,180,0.95)" }}>✓ {PIECE_LABEL[k]}</span>)}
                </div>
              )}

              {/* botones esquina */}
              <div style={{ position: "absolute", top: 130, right: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <button className="kh-b" onClick={() => setMuted((m) => !m)} style={{ background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 10, color: "#e9e7e2", padding: "8px 10px", fontSize: 14, cursor: "pointer" }}>{muted ? "🔇" : "🔊"}</button>
                <button className="kh-b" onClick={() => setHelp(true)} style={{ background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.14)", borderRadius: 10, color: "#e9e7e2", padding: "8px 11px", fontSize: 14, cursor: "pointer" }}>?</button>
              </div>

              {/* prompt de proximidad / dormir / subir */}
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 24, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, pointerEvents: "none" }}>
                {ready && <button className="kh-b" onClick={startClimb} style={{ ...btn([224, 150, 86]), width: "auto", pointerEvents: "auto", padding: "14px 24px", textAlign: "center", fontFamily: mono, letterSpacing: 1, background: "rgba(224,150,86,0.2)" }}>⬆ INTENTAR LA SUBIDA<div style={{ fontSize: 10, fontFamily: sans, letterSpacing: 0, color: "rgba(233,210,180,0.8)", marginTop: 3, textTransform: "none" }}>La figura está en el borde. Es ahora.</div></button>}
                {near && <button className="kh-b" onClick={() => openConvo(near)} style={{ ...btn(npcs[near].color), width: "auto", pointerEvents: "auto", padding: "12px 22px", textAlign: "center", fontFamily: sans, fontSize: 15, background: rgb(npcs[near].color, 0.18) }}>Hablar con <b>{npcs[near].name}</b><div style={{ fontSize: 11, color: "rgba(233,231,226,0.6)", marginTop: 2 }}>{npcs[near].role}</div></button>}
                <button className="kh-b" onClick={advance} style={{ ...btn([120, 156, 166]), width: "auto", pointerEvents: "auto", padding: "10px 20px", textAlign: "center", fontFamily: mono, letterSpacing: 1, fontSize: 13, background: "rgba(120,156,166,0.12)" }}>{player.phase === "day" ? "esperar a la noche" : "dormir"}</button>
              </div>
            </>
          )}
        </>
      )}

      {/* PANEL DE CONVERSACIÓN */}
      {convo && npc && (
        <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", justifyContent: "flex-end", background: "linear-gradient(rgba(0,0,0,0) 30%, rgba(6,6,10,0.55) 60%, rgba(6,6,10,0.9))" }}>
          {/* cabecera */}
          <div style={{ position: "absolute", top: 12, left: 12, right: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 12, height: 12, borderRadius: 12, background: rgb(npc.color), boxShadow: `0 0 12px ${rgb(npc.color, 0.7)}` }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: serif, fontSize: 17 }}>{npc.name}</div>
                <div style={{ fontSize: 11, color: "rgba(233,231,226,0.55)" }}>{npc.role}{apiOk === false && <span style={{ color: "rgba(210,140,120,0.85)" }}> · sin conexión con el modelo (modo local)</span>}{apiOk === true && <span style={{ color: "rgba(140,180,150,0.7)" }}> · en vivo</span>}</div>
              </div>
              <button className="kh-b" onClick={closeConvo} style={{ background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.14)", color: "#e9e7e2", borderRadius: 10, padding: "8px 12px", fontSize: 12, cursor: "pointer" }}>← dejar</button>
            </div>
            {/* medidores de relación + cómo ha caído lo último que dijiste */}
            <div style={{ display: "flex", gap: 7, marginTop: 8, background: "rgba(0,0,0,0.42)", borderRadius: 10, padding: "7px 9px" }}>
              {[["confianza", "trust", npc.color], ["cariño", "affection", [225, 175, 130]], ["miedo", "fear", [205, 95, 90]], ["depend.", "dependency", [175, 145, 205]], ["resent.", "resentment", [200, 110, 78]]].map(([lab, k, col]) => (
                <div key={k} style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: mono, fontSize: 7.5, letterSpacing: 0.5, color: "rgba(233,231,226,0.42)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{lab.toUpperCase()}</div>
                  <div style={{ height: 4, marginTop: 2, background: "rgba(255,255,255,0.08)", borderRadius: 2, overflow: "hidden" }}>
                    <div style={{ width: `${npc.state[k]}%`, height: "100%", borderRadius: 2, background: rgb(col), transition: "width .55s ease", animation: player.lucidity > 80 ? "flick 1.5s infinite" : "none" }} />
                  </div>
                </div>
              ))}
            </div>
            {convo.deltaPops && convo.deltaPops.length > 0 && (
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 5 }}>
                {convo.deltaPops.map((d, i) => <span key={i} className="kh-fade" style={{ fontFamily: mono, fontSize: 9, padding: "2px 6px", borderRadius: 8, background: d.v > 0 ? "rgba(150,190,160,0.14)" : "rgba(210,120,110,0.14)", color: d.v > 0 ? "rgba(175,210,185,0.95)" : "rgba(222,150,140,0.95)" }}>{d.v > 0 ? "+" : ""}{d.v} {d.label}</span>)}
              </div>
            )}
          </div>

          {/* registro — toca para revelar de golpe */}
          <div className="kh-sc" onClick={() => convo.revealing && revealAll()} style={{ maxHeight: "46dvh", overflowY: "auto", padding: "0 14px 8px", display: "flex", flexDirection: "column", gap: 11, marginBottom: 8 }}>
            {convo.log.map((m, i) => {
              if (m.who === "narr") return <p key={i} className="kh-fade" style={{ fontFamily: serif, fontStyle: "italic", fontSize: 13, color: "rgba(233,231,226,0.6)", textAlign: "center", lineHeight: 1.6 }}>{m.text}</p>;
              if (m.who === "gift") return <p key={i} className="kh-fade" style={{ fontFamily: mono, fontSize: 12, color: "rgba(233,210,180,0.95)", textAlign: "center", background: "rgba(224,150,86,0.12)", border: "1px solid rgba(224,150,86,0.35)", borderRadius: 10, padding: "8px 10px", lineHeight: 1.5 }}>✓ {m.text}</p>;
              if (m.who === "ghost") return <p key={i} className="kh-glitch" style={{ alignSelf: "flex-start", maxWidth: "80%", fontFamily: mono, fontSize: 11, letterSpacing: 1, fontStyle: "italic", color: "rgba(205,175,215,0.7)", textShadow: "0 0 8px rgba(150,90,170,0.6)" }}>{corrupt(m.text, 95)}</p>;
              if (m.who === "player") return <div key={i} className="kh-fade" style={{ alignSelf: "flex-end", maxWidth: "82%", background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.1)", padding: "9px 12px", borderRadius: "14px 14px 4px 14px", fontSize: 13.5, color: "rgba(233,231,226,0.9)" }}>{m.text}</div>;
              // npc: máquina de escribir + corrupción
              const full = m.full || ""; const rev = m.revealed == null ? full.length : m.revealed; const revealingThis = rev < full.length;
              const broke = m.broke && m.broke !== "nada";
              const shown = (revealingThis || broke) ? corrupt(full.slice(0, rev), broke ? Math.max(player.lucidity, 82) : player.lucidity) : full.slice(0, rev);
              return <div key={i} className="kh-fade" style={{ alignSelf: "flex-start", maxWidth: "90%" }}>
                <div style={{ fontFamily: serif, fontSize: 15.5, lineHeight: 1.58, whiteSpace: "pre-line", color: rgb(mixc(m.color, [255, 255, 255], 0.62)), background: rgb(m.color, 0.08), border: `1px solid ${broke ? "rgba(220,200,230,0.55)" : rgb(m.color, 0.2)}`, padding: "11px 13px", borderRadius: "14px 14px 14px 4px", boxShadow: broke ? "0 0 16px rgba(150,90,170,0.35)" : "none" }}>{shown}{revealingThis && <span style={{ opacity: 0.55 }}>▋</span>}</div>
                {m.offline && <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: 1, color: "rgba(210,140,120,0.6)", marginTop: 3 }}>· modo local ·</div>}
              </div>;
            })}
            {convo.thinking && <div className="kh-fade" style={{ alignSelf: "flex-start", fontFamily: serif, fontStyle: "italic", color: "rgba(233,231,226,0.4)", animation: "flick 1.2s infinite" }}>{npc.name} {npc.archetype === "roto" ? "tarda en responder" : "piensa"}…</div>}
          </div>

          {/* opciones dinámicas + texto libre */}
          <div style={{ padding: 12, background: "rgba(8,8,12,0.85)", borderTop: "1px solid rgba(255,255,255,0.07)" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 7, marginBottom: 9 }}>
              {convo.options.map((o, i) => {
                const busy = convo.thinking || convo.revealing;
                const ic = o.check ? COLD : (INTENT_COLOR[o.intent] || npc.color);
                const label = o.check ? (o.check === "lucidez" ? "TIRADA · LUCIDEZ" : "PEDIR · " + (PIECE_LABEL[o.check] || "").toUpperCase()) : (INTENT_LABEL[o.intent] || "DECIR");
                return <button key={i} disabled={busy} className="kh-b" onClick={() => sendTurn(o.text)} style={{ display: "flex", alignItems: "stretch", padding: 0, overflow: "hidden", borderRadius: 12, border: `1px solid ${rgb(ic, o.check ? 0.6 : 0.38)}`, background: o.check ? rgb(COLD, 0.1) : "rgba(255,255,255,0.035)", color: "#e9e7e2", cursor: busy ? "default" : "pointer", opacity: busy ? 0.4 : 1, textAlign: "left" }}>
                  <span style={{ width: 4, flexShrink: 0, background: rgb(ic), boxShadow: o.check ? `0 0 8px ${rgb(ic, 0.7)}` : "none" }} />
                  <span style={{ flex: 1, padding: "9px 12px", display: "flex", flexDirection: "column", gap: 3 }}>
                    <span style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: 1.5, color: rgb(mixc(ic, [255, 255, 255], 0.28)) }}>{o.check ? "◆ " : ""}{label}</span>
                    <span style={{ fontFamily: serif, fontSize: 13.5, lineHeight: 1.35 }}>{o.text}</span>
                  </span>
                </button>;
              })}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input value={convo.input} onChange={(e) => setConvo((cv) => ({ ...cv, input: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter" && convo.input.trim() && !convo.thinking && !convo.revealing) sendTurn(convo.input.trim()); }} placeholder={convo.revealing ? "…" : "o dile lo que quieras…"} disabled={convo.thinking} style={{ flex: 1, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 12, padding: "11px 13px", color: "#e9e7e2", fontSize: 14, fontFamily: sans }} />
              <button className="kh-b" onClick={() => convo.input.trim() && sendTurn(convo.input.trim())} disabled={convo.thinking || convo.revealing} style={{ background: rgb(npc.color, 0.18), border: `1px solid ${rgb(npc.color, 0.45)}`, color: "#e9e7e2", borderRadius: 12, padding: "0 16px", fontSize: 16, cursor: "pointer", opacity: convo.thinking || convo.revealing ? 0.4 : 1 }}>→</button>
            </div>
          </div>
        </div>
      )}

      {/* ---- capa SUEÑO ---- */}
      {view === "dream" && (
        <>
          <div style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 50% 40%, rgba(80,30,90,0.2), rgba(10,5,16,0.85))", pointerEvents: "none" }} />
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 28, textAlign: "center", pointerEvents: "none" }}>
            {dream.frags.map((f, i) => <p key={i} className="kh-fade" style={{ fontFamily: serif, fontStyle: "italic", fontSize: 18, lineHeight: 1.7, color: "rgba(240,220,240,0.95)", marginBottom: 24, animationDelay: `${i * 0.4}s` }}>{f}</p>)}
            <button className="kh-b" onClick={wake} style={{ ...btn([206, 150, 206]), width: "auto", padding: "12px 32px", textAlign: "center", fontFamily: mono, letterSpacing: 2, marginTop: 8, background: "rgba(206,150,206,0.1)", pointerEvents: "auto" }}>DESPERTAR</button>
          </div>
        </>
      )}

      {/* ---- capa SUBIDA / FINAL ---- */}
      {view === "climb" && (
        <>
          <div style={{ position: "absolute", inset: 0, background: climb.ending ? "rgba(8,8,14,0.55)" : "linear-gradient(rgba(6,6,10,0.35), rgba(6,6,10,0.65))", pointerEvents: "none" }} />
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 26 }}>
            {!climb.ending ? (
              <p key={climb.beat} className="kh-fade" style={{ fontFamily: serif, fontSize: 17, lineHeight: 1.75, color: "rgba(240,235,230,0.96)", textShadow: "0 2px 12px #000", maxWidth: 440 }}>{climbBeats[Math.max(0, climb.beat)]}</p>
            ) : (
              <div className="kh-fade">
                <p style={{ fontFamily: serif, fontSize: 16, lineHeight: 1.8, whiteSpace: "pre-line", color: "rgba(240,235,230,0.96)", textShadow: "0 2px 12px #000", marginBottom: 22 }}>{climb.ending}</p>
                <button className="kh-b" onClick={restart} style={{ ...btn(null), width: "auto", padding: "12px 26px", textAlign: "center", fontFamily: mono, letterSpacing: 2 }}>VOLVER AL FONDO</button>
              </div>
            )}
          </div>
        </>
      )}

      {/* AYUDA */}
      {help && (
        <div onClick={() => setHelp(false)} style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.82)", display: "flex", padding: 22, zIndex: 30 }}>
          <div style={{ ...panel, margin: "auto", maxWidth: 380 }} className="kh-fade" onClick={(e) => e.stopPropagation()}>
            <div style={{ fontFamily: serif, fontSize: 20, marginBottom: 10 }}>Cómo se sale de un hoyo</div>
            <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "rgba(233,231,226,0.82)", marginBottom: 9 }}><b>Moverte:</b> arrastra la mitad derecha de la pantalla para mirar; usa la mitad izquierda como joystick para andar. En ordenador, WASD + ratón. Acércate a un vecino para hablar.</p>
            <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "rgba(233,231,226,0.82)", marginBottom: 9 }}><b>Nadie sale a la fuerza: sales a través de la gente.</b> Cada vecino guarda algo y solo lo da en cierto estado emocional, que cambia con lo que les dices. Y sus <b>opiniones se mueven</b>: puedes convencer al campamento, poco a poco, de que salir es posible.</p>
            <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "rgba(233,231,226,0.82)", marginBottom: 9 }}><b>La lucidez</b> lo gobierna todo. Despertar (mirar la figura de noche, soñar, hablar con Sela, preguntar por la salida) la sube: te acerca a salir, pero el hoyo se vuelve más terrible y Mara empieza a temer perderte. Quedarte a gusto la baja.</p>
            <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "rgba(233,231,226,0.82)" }}>Reúne <b>la verdad</b> (Sela), <b>la cuerda</b> (Tobi) y <b>la despedida</b> (Mara) — esta última exige convencerla de que salir es posible — sube tu lucidez, y una noche en que la figura te salude, mira hacia arriba: podrás intentar la subida.</p>
            <button className="kh-b" onClick={() => setHelp(false)} style={{ ...btn(null), textAlign: "center", marginTop: 14, fontFamily: mono, letterSpacing: 1 }}>volver</button>
          </div>
        </div>
      )}
    </div>
  );
}
