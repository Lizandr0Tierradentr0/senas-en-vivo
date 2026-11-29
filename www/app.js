/* Señas en Vivo · interfaz y flujo de la app */
(() => {
  'use strict';

  const C = window.LSMCore;
  const CFG = window.APP_CONFIG || {};
  const $ = (s) => document.querySelector(s);

  // ------------------------------------------------------------ vocabulario base
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'LL', 'M', 'N', 'Ñ', 'O',
    'P', 'Q', 'R', 'RR', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];
  const DYN_LETTERS = new Set(['J', 'K', 'LL', 'Ñ', 'Q', 'RR', 'X', 'Z']);
  const WORDS = ['Hola', 'Gracias', 'Por favor', 'Sí', 'No', 'Ayuda', 'Perdón', 'Bien', 'Mal', 'Yo', 'Tú',
    'Nombre', 'Agua', 'Comer', 'Baño', 'Casa', 'Trabajo', 'Familia', 'Mamá', 'Papá', 'Amigo',
    'Buenos días', 'Te quiero'];

  function defaultSigns() {
    return [
      ...LETTERS.map((l) => ({ id: 'l-' + l, label: l, kind: 'letter', type: DYN_LETTERS.has(l) ? 'dynamic' : 'static', samples: [] })),
      ...WORDS.map((w) => ({ id: 'w-' + C.norm(w).replace(/\s+/g, '-'), label: w, kind: 'word', type: 'dynamic', samples: [] }))
    ];
  }

  // ------------------------------------------------------------ preferencias
  const PREF_KEY = 'sev-prefs';
  const prefs = Object.assign({ sens: 1, hand: 'right', speed: 1, mirror: false, mode: 'auto', camOn: false }, readPrefs());
  function readPrefs() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* sin almacenamiento */ }
  }

  // ------------------------------------------------------------ almacenamiento (IndexedDB)
  const Store = (() => {
    const mem = {};
    let dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise((res, rej) => {
        try {
          const r = indexedDB.open('senas-en-vivo', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        } catch (e) { rej(e); }
      });
      return dbp;
    }
    async function get(k) {
      try {
        const db = await open();
        return await new Promise((res, rej) => {
          const q = db.transaction('kv', 'readonly').objectStore('kv').get(k);
          q.onsuccess = () => res(q.result);
          q.onerror = () => rej(q.error);
        });
      } catch (e) {
        try { const v = localStorage.getItem('sev:' + k); return v ? JSON.parse(v) : mem[k]; } catch (_) { return mem[k]; }
      }
    }
    async function set(k, v) {
      mem[k] = v;
      try {
        const db = await open();
        await new Promise((res, rej) => {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(v, k);
          tx.oncomplete = () => res();
          tx.onerror = () => rej(tx.error);
        });
        return true;
      } catch (e) {
        try { localStorage.setItem('sev:' + k, JSON.stringify(v)); return true; } catch (_) { return false; }
      }
    }
    return { get, set };
  })();

  let signs = [];
  let saveTimer = null;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const ok = await Store.set('signs', signs);
      if (!ok) toast('No pude guardar en este dispositivo. Descarga un respaldo desde Ajustes.');
    }, 250);
  }
  const findSign = (id) => signs.find((s) => s.id === id);
  const sampleCount = (s) => (s.samples || []).length;

  // ------------------------------------------------------------ utilidades UI
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function vibrate(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { /* nada */ } }

  const colors = {};
  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    colors.hand1 = v('--hand1') || '#E39B12';
    colors.hand2 = v('--hand2') || '#1A8FA0';
    colors.stage = v('--stage') || '#0D1311';
    colors.stageDim = v('--stage-dim') || '#2B3833';
    colors.stageInk = v('--stage-ink') || '#EEF3F0';
  }

  function setRadio(groupEl, attr, value) {
    groupEl.querySelectorAll('[role="radio"]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset[attr] === value)));
  }

  // ------------------------------------------------------------ capa nativa (Capacitor)
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  async function loadNativeRuntime() {
    const cap = window.Capacitor;
    if (!cap || typeof cap.registerPlugin === 'function') return;
    try { await loadScript('capacitor.js'); } catch (e) { /* el puente nativo basta */ }
  }
  function isNative() {
    const cap = window.Capacitor;
    if (!cap) return false;
    try { return cap.isNativePlatform ? cap.isNativePlatform() : !!cap.PluginHeaders; } catch (e) { return false; }
  }
  function nativePlugin(name) {
    if (!isNative()) return null;
    const cap = window.Capacitor;
    if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
    if (typeof cap.registerPlugin === 'function') { try { return cap.registerPlugin(name); } catch (e) { /* sigue */ } }
    if (typeof cap.nativePromise === 'function' && (cap.PluginHeaders || []).some((h) => h.name === name)) {
      return new Proxy({}, { get: (_, m) => (opts) => cap.nativePromise(name, m, opts || {}) });
    }
    return null;
  }

  // ------------------------------------------------------------ cámara + MediaPipe
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');

  const cam = { stream: null, facing: 'user', starting: false };
  let landmarker = null;
  let modelState = 'idle'; // idle | loading | ready | error
  let lastVideoTime = -1;
  let lastHands = [];

  function cameraErrorText(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'No hay permiso para usar la cámara. Actívalo en los ajustes del teléfono o del navegador y vuelve a intentar.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No encontré una cámara disponible en este dispositivo.';
    if (n === 'NotReadableError') return 'Otra app está usando la cámara. Ciérrala y vuelve a intentar.';
    return 'No pude encender la cámara' + (n ? ' (' + n + ')' : '') + '.';
  }

  async function startCamera() {
    if (cam.stream) return true;
    if (cam.starting) {
      while (cam.starting) await sleep(80);
      return !!cam.stream;
    }
    const err = $('#camError');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      err.textContent = 'Este navegador no permite usar la cámara. Ábrelo en Chrome con https o usa la app instalada.';
      err.hidden = false;
      return false;
    }
    cam.starting = true;
    setHud('Encendiendo cámara…', 'busy');
    try {
      cam.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: cam.facing, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
    } catch (e) {
      cam.starting = false;
      err.textContent = cameraErrorText(e);
      err.hidden = false;
      $('#camOff').hidden = false;
      setHud('Cámara apagada', '');
      return false;
    }
    video.srcObject = cam.stream;
    try { await video.play(); } catch (e) { /* algunos WebView reproducen solos */ }
    cam.starting = false;
    err.hidden = true;
    $('#camOff').hidden = true;
    $('#btnFlip').hidden = false;
    prefs.camOn = true; savePrefs();
    seg.reset();
    loadModel();
    if (modelState === 'ready') setHud('Listo', 'live');
    return true;
  }

  function stopCamera() {
    if (cam.stream) cam.stream.getTracks().forEach((t) => t.stop());
    cam.stream = null;
    video.srcObject = null;
    lastHands = [];
    setHud('Cámara en pausa', '');
  }

  async function flipCamera() {
    cam.facing = cam.facing === 'user' ? 'environment' : 'user';
    stopCamera();
    await startCamera();
  }

  async function loadModel() {
    if (modelState === 'loading' || modelState === 'ready') return;
    modelState = 'loading';
    setHud('Cargando modelo de manos…', 'busy');
    try {
      const abs = (p) => new URL(p, location.href).href;
      const vision = await import(abs(CFG.visionBundle));
      const fileset = await vision.FilesetResolver.forVisionTasks(abs(CFG.wasmBase));
      const options = (delegate) => ({
        baseOptions: { modelAssetPath: abs(CFG.model), delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5
      });
      try { landmarker = await vision.HandLandmarker.createFromOptions(fileset, options('GPU')); }
      catch (e) { landmarker = await vision.HandLandmarker.createFromOptions(fileset, options('CPU')); }
      modelState = 'ready';
      setHud(cam.stream ? 'Listo' : 'Cámara en pausa', cam.stream ? 'live' : '');
    } catch (e) {
      console.error(e);
      modelState = 'error';
      setHud('Sin modelo · toca para reintentar', '');
      toast('No se pudo cargar el modelo de manos. Revisa tu conexión.');
    }
  }

  function toHands(res) {
    if (!res || !res.landmarks) return [];
    const hd = res.handedness || res.handednesses || [];
    return res.landmarks.map((lms, i) => ({ lms, label: (hd[i] && hd[i][0] && hd[i][0].categoryName) || 'Right' }));
  }

  let hudText = '';
  function setHud(text, cls) {
    const el = $('#hudStatus');
    if (hudText === text) return;
    hudText = text;
    el.textContent = text;
    el.className = 'chip' + (cls ? ' ' + cls : '');
  }
  function hudHands(n) {
    if (modelState !== 'ready' || !cam.stream) return;
    setHud(n === 0 ? 'Sin manos a la vista' : n === 1 ? 'Una mano' : 'Dos manos', 'live');
  }

  // ------------------------------------------------------------ bucle principal
  function loop() {
    requestAnimationFrame(loop);
    const now = performance.now();
    if (cam.stream && video.readyState >= 2 && video.videoWidth) {
      if (landmarker && video.currentTime !== lastVideoTime) {
        lastVideoTime = video.currentTime;
        let res = null;
        try { res = landmarker.detectForVideo(video, now); } catch (e) { /* cuadro perdido */ }
        lastHands = toHands(res);
        onFrame(lastHands, now);
      }
      const sheetOpen = $('#signSheet').open;
      if (sheetOpen && !previewPlayer.playing) drawCamera($('#recCanvas'), lastHands);
      else if (!sheetOpen && currentTab === 'traducir') drawCamera($('#camCanvas'), lastHands);
    }
  }

  function onFrame(hands, now) {
    const aspect = video.videoWidth / video.videoHeight;
    const frame = C.buildFrame(hands, aspect, prefs.hand);
    hudHands(hands.length);
    if (rec.active) recPush(frame, now);
    else if (currentTab === 'traducir' && !$('#signSheet').open) recognizeFrame(frame, now);
  }

  function orderHands(hands) {
    if (hands.length < 2) return hands;
    const want = prefs.hand === 'left' ? 'Left' : 'Right';
    return hands[0].label !== want && hands[1].label === want ? [hands[1], hands[0]] : hands;
  }

  function drawCamera(canvas, hands) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw) return;
    if (canvas.width !== vw || canvas.height !== vh) { canvas.width = vw; canvas.height = vh; }
    const ctx = canvas.getContext('2d');
    ctx.save();
    if (cam.facing === 'user') { ctx.translate(vw, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, 0, 0, vw, vh);
    const ordered = orderHands(hands);
    for (let i = ordered.length - 1; i >= 0; i--) {
      const pts = ordered[i].lms.map((p) => [p.x * vw, p.y * vh]);
      drawSkeleton(ctx, pts, i === 0 ? colors.hand1 : colors.hand2, Math.max(2.5, vw / 180), 1);
    }
    ctx.restore();
  }

  function drawSkeleton(ctx, pts, color, lw, alpha) {
    ctx.globalAlpha = alpha;
    // palma
    ctx.beginPath();
    [0, 1, 5, 9, 13, 17].forEach((k, j) => (j ? ctx.lineTo(pts[k][0], pts[k][1]) : ctx.moveTo(pts[k][0], pts[k][1])));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * 0.22;
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [a, b] of C.HAND_CONNECTIONS) { ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); }
    ctx.stroke();
    ctx.fillStyle = color;
    for (let i = 0; i < pts.length; i++) {
      const tip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
      ctx.beginPath();
      ctx.arc(pts[i][0], pts[i][1], lw * (tip ? 1.45 : 0.95), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ señas → texto
  const seg = new C.Segmenter();
  const recognizer = new C.Recognizer();
  let text = '';
  let freshToken = '';
  let blockStatic = false;
  let lastStatic = null;
  let pendingHold = null;

  function rebuildRecognizer() {
    recognizer.sens = prefs.sens;
    recognizer.load(signs, prefs.mode === 'auto' ? null : prefs.mode);
    const recorded = signs.filter((s) => sampleCount(s) > 0);
    const inMode = recorded.filter((s) => prefs.mode === 'auto' || s.kind === prefs.mode);
    $('#dictCount').textContent = recorded.length ? inMode.length + (inMode.length === 1 ? ' seña lista' : ' señas listas') : '';
    $('#emptyHint').hidden = recorded.length > 0;
  }

  function tryStatic(frame) {
    const r = recognizer.classifyStatic(frame);
    if (r && r.accepted && r.label !== lastStatic) { emit(r); lastStatic = r.label; return true; }
    return !!(r && r.accepted);
  }

  function recognizeFrame(frame, now) {
    const evs = seg.push(frame, now);
    showCandidate(frame && recognizer.hasStatic ? recognizer.classifyStatic(frame) : null);
    for (const e of evs) {
      if (e.type === 'move') { blockStatic = false; lastStatic = null; pendingHold = null; }
      else if (e.type === 'segment') {
        if (recognizer.hasDynamic) {
          const r = recognizer.classifyDynamic(e.frames);
          if (r && r.accepted) { emit(r); blockStatic = true; lastStatic = null; }
        }
      } else if (e.type === 'hold') {
        if (!blockStatic && recognizer.hasStatic) {
          pendingHold = tryStatic(e.frame) ? null : { next: now + 250, tries: 0 };
        }
      } else if (e.type === 'gap') {
        lastStatic = null; pendingHold = null;
        if (text && !/\s$/.test(text)) { text += ' '; freshToken = ''; renderTranscript(); }
      }
    }
    // reintenta la seña estática mientras la mano siga quieta
    if (pendingHold && frame && !seg.inSeg && seg.stillSince != null && now >= pendingHold.next) {
      if (tryStatic(C.averageFrames(seg.recent)) || ++pendingHold.tries >= 8) pendingHold = null;
      else pendingHold.next = now + 250;
    }
    if (!frame) pendingHold = null;
  }

  function emit(r) {
    const token = r.label.toLowerCase();
    if (r.kind === 'letter') {
      text += token;
    } else {
      if (text && !/\s$/.test(text)) text += ' ';
      text += token + ' ';
    }
    freshToken = token;
    renderTranscript();
    const fl = $('#emitFlash');
    fl.textContent = r.label;
    fl.classList.remove('show');
    void fl.offsetWidth;
    fl.classList.add('show');
    vibrate(15);
  }

  function renderTranscript() {
    const el = $('#transcript');
    el.textContent = '';
    if (!text) return;
    const shown = text.charAt(0).toUpperCase() + text.slice(1);
    const trimmed = shown.replace(/\s+$/, '');
    const idx = freshToken ? trimmed.toLowerCase().lastIndexOf(freshToken) : -1;
    if (idx >= 0 && idx + freshToken.length === trimmed.length) {
      el.append(document.createTextNode(shown.slice(0, idx)));
      const s = document.createElement('span');
      s.className = 'fresh';
      s.textContent = shown.slice(idx, idx + freshToken.length);
      el.append(s, document.createTextNode(shown.slice(idx + freshToken.length)));
    } else {
      el.append(document.createTextNode(shown));
    }
    const caret = document.createElement('span');
    caret.className = 'caret';
    el.append(caret);
  }

  let candShown = false;
  function showCandidate(r) {
    const box = $('#candidate');
    if (!r) { if (candShown) { box.hidden = true; candShown = false; } return; }
    if (!candShown) { box.hidden = false; candShown = true; }
    $('#candLabel').textContent = r.label;
    $('#candBar').style.width = Math.round(r.conf * 100) + '%';
    box.classList.toggle('ok', r.accepted);
  }

  // ------------------------------------------------------------ voz
  async function speak(t) {
    t = (t || '').trim();
    if (!t) { toast('No hay texto para leer'); return; }
    const TTS = nativePlugin('TextToSpeech');
    if (TTS) {
      try { await TTS.speak({ text: t, lang: 'es-MX', rate: 1.0, pitch: 1.0, volume: 1.0, category: 'ambient' }); return; }
      catch (e) { /* intenta con el navegador */ }
    }
    if ('speechSynthesis' in window) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(t);
      u.lang = 'es-MX';
      const voices = speechSynthesis.getVoices();
      const v = voices.find((x) => /es[-_]MX/i.test(x.lang)) || voices.find((x) => /^es/i.test(x.lang));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
      return;
    }
    toast('Este dispositivo no puede leer en voz alta');
  }

  function setupDictation() {
    const btn = $('#btnMic');
    const input = $('#composeInput');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const native = nativePlugin('SpeechRecognition');
    if (!native && !SR) return;
    btn.hidden = false;
    let listening = false;
    let webRec = null;
    btn.addEventListener('click', async () => {
      if (listening) { try { webRec && webRec.stop(); } catch (e) { /* nada */ } return; }
      if (native) {
        try {
          await native.requestPermissions();
          btn.classList.add('listening'); listening = true;
          const r = await native.start({ language: 'es-MX', maxResults: 1, prompt: 'Habla ahora', popup: true, partialResults: false });
          const said = r && r.matches && r.matches[0];
          if (said) input.value = said;
        } catch (e) {
          toast('No pude escuchar. Revisa el permiso del micrófono.');
        } finally { btn.classList.remove('listening'); listening = false; }
        return;
      }
      webRec = new SR();
      webRec.lang = 'es-MX';
      webRec.interimResults = true;
      webRec.onresult = (ev) => { input.value = Array.from(ev.results).map((x) => x[0].transcript).join(''); };
      webRec.onerror = (ev) => { if (ev.error !== 'aborted') toast('No pude escuchar (' + ev.error + ').'); };
      webRec.onend = () => { btn.classList.remove('listening'); listening = false; };
      try { webRec.start(); btn.classList.add('listening'); listening = true; }
      catch (e) { toast('El dictado no está disponible ahora.'); }
    });
  }

  // ------------------------------------------------------------ avatar (texto → señas)
  function drawAvatar(canvas, frame, opts) {
    opts = opts || {};
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = colors.stage;
    ctx.fillRect(0, 0, W, H);
    const boxH = Math.min(H, (W * 3) / 4);
    const boxW = (boxH * 4) / 3;
    const ox = (W - boxW) / 2;
    const oy = (H - boxH) / 2;
    const U = boxH;
    const cx = ox + boxW / 2;
    const cy = oy + boxH / 2;

    // silueta de referencia
    ctx.fillStyle = colors.stageDim;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 0.17 * U, 0.105 * U, 0.13 * U, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx - 0.05 * U, cy - 0.06 * U);
    ctx.lineTo(cx + 0.05 * U, cy - 0.06 * U);
    ctx.lineTo(cx + 0.06 * U, cy + 0.06 * U);
    ctx.quadraticCurveTo(cx + 0.36 * U, cy + 0.08 * U, cx + 0.42 * U, cy + 0.26 * U);
    ctx.lineTo(cx + 0.46 * U, oy + boxH);
    ctx.lineTo(cx - 0.46 * U, oy + boxH);
    ctx.lineTo(cx - 0.42 * U, cy + 0.26 * U);
    ctx.quadraticCurveTo(cx - 0.36 * U, cy + 0.08 * U, cx - 0.06 * U, cy + 0.06 * U);
    ctx.closePath();
    ctx.fill();

    if (opts.missing) {
      ctx.fillStyle = colors.stageInk;
      ctx.globalAlpha = 0.5;
      ctx.font = '800 ' + Math.round(0.28 * U) + 'px ' + getComputedStyle(document.body).getPropertyValue('--font-display');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', cx, cy + 0.18 * U);
      ctx.globalAlpha = 1;
    }
    if (!frame) return;
    const sx = opts.mirror ? -1 : 1;
    const lw = Math.max(3, U * 0.016);
    for (let s = 1; s >= 0; s--) {
      const alpha = s === 1 ? clamp(frame[C.HAS2], 0, 1) : 1;
      if (alpha < 0.05) continue;
      const b = s * C.HAND;
      const px = frame[b + 63];
      const py = frame[b + 64];
      const size = frame[b + 65] || 0.12;
      const pts = [];
      for (let i = 0; i < C.N_LM; i++) {
        const x = px + frame[b + i * 3] * size;
        const y = py + frame[b + i * 3 + 1] * size;
        pts.push([cx + sx * x * U, cy + y * U]);
      }
      drawSkeleton(ctx, pts, s === 0 ? colors.hand1 : colors.hand2, lw, alpha);
    }
  }

  class Player {
    constructor(canvas) { this.c = canvas; this.raf = 0; this.tl = []; this.mirror = false; }
    get playing() { return !!this.raf; }
    fit() {
      const r = this.c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round((r.width || 640) * dpr);
      const h = Math.round((r.height || 480) * dpr);
      if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; }
    }
    idle(frame) { this.fit(); drawAvatar(this.c, frame || null, { mirror: this.mirror }); }
    stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
    play(tl, o) {
      this.stop();
      this.fit();
      this.tl = tl;
      this.speed = o.speed || 1;
      this.mirror = !!o.mirror;
      this.onClip = o.onClip;
      this.onEnd = o.onEnd;
      this.cur = -1;
      const total = tl.length ? tl[tl.length - 1].t1 : 0;
      const t0 = performance.now();
      const step = (now) => {
        const t = (now - t0) * this.speed;
        if (t >= total) {
          this.raf = 0;
          if (tl.length) this.drawAt(total - 1);
          if (this.onEnd) this.onEnd();
          return;
        }
        this.drawAt(t);
        this.raf = requestAnimationFrame(step);
      };
      this.raf = requestAnimationFrame(step);
    }
    drawAt(t) {
      let segm = this.tl[0];
      for (const s of this.tl) { if (t >= s.t0 && t < s.t1) { segm = s; break; } if (t >= s.t1) segm = s; }
      if (!segm) return;
      if (segm.ci !== this.cur) { this.cur = segm.ci; if (this.onClip) this.onClip(segm.ci); }
      const u = clamp((t - segm.t0) / Math.max(1, segm.t1 - segm.t0), 0, 1);
      let f = null;
      if (segm.kind === 'hold') f = segm.f;
      else if (segm.kind === 'lerp') { const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; f = C.lerpFrame(segm.a, segm.b, e); }
      else if (segm.kind === 'seq') {
        const n = segm.frames.length;
        const p = u * (n - 1);
        const i = Math.floor(p);
        f = C.lerpFrame(segm.frames[i], segm.frames[Math.min(i + 1, n - 1)], p - i);
      }
      drawAvatar(this.c, f, { mirror: this.mirror, missing: segm.kind === 'missing' });
    }
  }

  function clipOf(sign, label, wi) {
    const sm = sign.samples[sign.samples.length - 1];
    if (sign.type === 'static') return { label, wi, frames: [sm.frames[Math.floor(sm.frames.length / 2)]], dur: 0 };
    return { label, wi, frames: sm.frames, dur: clamp(sm.dur || 1000, 500, 2500) };
  }

  function nudged(f) {
    const g = f.slice();
    g[64] -= 0.035;
    if (g[C.HAS2] > 0.5) g[C.H1 + 64] -= 0.035;
    return g;
  }

  function planText(input) {
    const toks = C.tokenize(input);
    const words = new Map();
    const letters = new Map();
    for (const s of signs) {
      if (!sampleCount(s)) continue;
      (s.kind === 'word' ? words : letters).set(C.norm(s.label), s);
    }
    const clips = [];
    const chips = [];
    const missing = new Set();
    let i = 0;
    while (i < toks.length) {
      let hit = null;
      let n = 0;
      for (let k = Math.min(4, toks.length - i); k >= 1; k--) {
        const ph = toks.slice(i, i + k).join(' ');
        if (words.has(ph)) { hit = words.get(ph); n = k; break; }
      }
      const wi = chips.length;
      if (hit) {
        chips.push({ text: hit.label, spelled: false });
        clips.push(clipOf(hit, hit.label, wi));
        i += n;
        continue;
      }
      const w = toks[i];
      chips.push({ text: w, spelled: true });
      for (const L of C.spell(w, (k) => letters.has(k))) {
        const s = letters.get(L);
        if (s) clips.push(clipOf(s, L.toUpperCase(), wi));
        else { missing.add(L.toUpperCase()); clips.push({ label: L.toUpperCase(), wi, missing: true }); }
      }
      i++;
    }
    return { clips, chips, missing: [...missing] };
  }

  function buildTimeline(clips) {
    const tl = [];
    let t = 0;
    let prev = null;
    let prevClip = null;
    const push = (d, o) => { tl.push(Object.assign({ t0: t, t1: t + d }, o)); t += d; };
    clips.forEach((c, ci) => {
      if (c.missing) { push(700, { kind: 'missing', ci }); prev = null; prevClip = c; return; }
      const first = c.frames[0];
      if (prev) {
        if (prevClip && prevClip.wi !== c.wi) push(260, { kind: 'hold', f: prev, ci: ci - 1 });
        if (prevClip && prevClip.label === c.label && c.frames.length === 1) {
          const nd = nudged(prev);
          push(140, { kind: 'lerp', a: prev, b: nd, ci });
          push(140, { kind: 'lerp', a: nd, b: first, ci });
        } else {
          push(240, { kind: 'lerp', a: prev, b: first, ci });
        }
      }
      if (c.frames.length === 1) push(700, { kind: 'hold', f: first, ci });
      else { push(c.dur, { kind: 'seq', frames: c.frames, ci }); push(180, { kind: 'hold', f: c.frames[c.frames.length - 1], ci }); }
      prev = c.frames[c.frames.length - 1];
      prevClip = c;
    });
    return tl;
  }

  let avatarPlayer;
  let previewPlayer;

  function renderChips(chips, current) {
    const box = $('#playerTokens');
    box.textContent = '';
    chips.forEach((c, i) => {
      const s = document.createElement('span');
      s.className = 'token' + (c.spelled ? ' spelled' : '') + (i === current ? ' now' : '');
      s.textContent = c.text;
      box.append(s);
    });
  }

  function playText() {
    const input = $('#composeInput').value;
    const plan = planText(input);
    const note = $('#missingNote');
    if (!plan.clips.length) {
      $('#playerWord').textContent = 'Escribe algo abajo';
      $('#playerNote').textContent = 'Las manos se animan con tus propias grabaciones.';
      renderChips([], -1);
      note.hidden = true;
      return;
    }
    if (plan.missing.length) {
      note.hidden = false;
      note.innerHTML = '';
      note.append('Faltan por grabar: ');
      const strong = document.createElement('strong');
      strong.textContent = plan.missing.join(', ');
      note.append(strong, '. Grábalas en Entrenar para que se vean.');
    } else {
      note.hidden = true;
    }
    renderChips(plan.chips, 0);
    avatarPlayer.play(buildTimeline(plan.clips), {
      speed: prefs.speed,
      mirror: prefs.mirror,
      onClip: (ci) => {
        const c = plan.clips[ci];
        if (!c) return;
        const chip = plan.chips[c.wi];
        $('#playerWord').textContent = c.label;
        $('#playerNote').textContent = c.missing ? 'Falta grabar esta letra'
          : chip.spelled ? 'Deletreando «' + chip.text + '»' : 'Palabra';
        renderChips(plan.chips, c.wi);
      },
      onEnd: () => { $('#playerNote').textContent = 'Listo. Toca «Mostrar en señas» para repetir.'; }
    });
  }

  // ------------------------------------------------------------ grabación de muestras
  const rec = { active: false, busy: false, type: 'static', frames: [], until: 0, seg: null, result: null, sign: null };
  let currentSign = null;

  function setRecStatus(msg, cls) {
    const el = $('#recStatus');
    el.textContent = msg;
    el.className = 'rec-status' + (cls ? ' ' + cls : '');
  }

  async function startRecording() {
    const sign = currentSign;
    if (!sign || rec.busy) return;
    previewPlayer.stop();
    rec.busy = true;
    $('#btnRecord').disabled = true;
    $('#btnPreview').disabled = true;
    if (!(await startCamera())) {
      setRecStatus('Necesito la cámara para grabar.', 'bad');
      return endRecUI();
    }
    if (modelState !== 'ready') {
      setRecStatus('Cargando el modelo de manos…');
      const t0 = performance.now();
      while (modelState === 'loading' && performance.now() - t0 < 30000) await sleep(150);
      if (modelState !== 'ready') { setRecStatus('No se cargó el modelo de manos. Revisa tu conexión.', 'bad'); return endRecUI(); }
    }
    setRecStatus(sign.type === 'static' ? 'Prepara la seña…' : 'Prepárate: haz la seña completa al terminar la cuenta.');
    const cd = $('#countdown');
    cd.hidden = false;
    for (const n of [3, 2, 1]) {
      if (!$('#signSheet').open) { cd.hidden = true; return endRecUI(); }
      cd.textContent = n;
      await sleep(650);
    }
    cd.hidden = true;
    $('#recDot').hidden = false;
    const now = performance.now();
    rec.sign = sign;
    rec.type = sign.type;
    rec.frames = [];
    rec.result = null;
    if (rec.type === 'static') {
      rec.until = now + 1400;
      setRecStatus('Mantén la seña quieta…');
    } else {
      rec.seg = new C.Segmenter({ gapMs: 1e9 });
      rec.until = now + 5000;
      setRecStatus('¡Ahora! Haz la seña con su movimiento.');
    }
    rec.active = true;
  }

  function recPush(frame, now) {
    if (rec.type === 'static') {
      if (frame) rec.frames.push(frame);
      if (now >= rec.until) finishRecording();
      return;
    }
    for (const e of rec.seg.push(frame, now)) {
      if (e.type === 'segment' && !rec.result) { rec.result = { frames: e.frames, dur: e.dur }; finishRecording(); return; }
    }
    if (now >= rec.until) finishRecording();
  }

  function endRecUI() {
    rec.busy = false;
    $('#btnRecord').disabled = false;
    $('#btnPreview').disabled = !(currentSign && sampleCount(currentSign));
  }

  function finishRecording() {
    rec.active = false;
    $('#recDot').hidden = true;
    const sign = rec.sign;
    let sample = null;
    if (rec.type === 'static') {
      const fr = rec.frames;
      if (fr.length < 6) {
        setRecStatus('No vi tu mano el tiempo suficiente. Ponla dentro del cuadro, con buena luz.', 'bad');
        return endRecUI();
      }
      const pick = [];
      const k = Math.min(10, fr.length);
      for (let i = 0; i < k; i++) pick.push(C.roundFrame(fr[Math.floor(((i + 0.5) * fr.length) / k)]));
      sample = { frames: pick, dur: 0, at: Date.now() };
    } else {
      if (!rec.result) {
        setRecStatus('No detecté el movimiento. Empieza con la mano a la vista y haz la seña completa.', 'bad');
        return endRecUI();
      }
      sample = { frames: C.resample(rec.result.frames, C.SEQ_N).map(C.roundFrame), dur: Math.round(rec.result.dur), at: Date.now() };
    }

    // ¿se parece demasiado a otra seña ya grabada?
    const others = new C.Recognizer().load(signs.filter((s) => s !== sign && s.type === sign.type));
    const near = sign.type === 'static'
      ? others.classifyStatic(C.averageFrames(sample.frames))
      : others.classifyDynamic(sample.frames);
    const tooClose = near && near.d < (sign.type === 'static' ? C.T_STATIC : C.T_DYN) * 0.55;

    sign.samples.push(sample);
    persist();
    rebuildRecognizer();
    renderTraining();
    updateSheet();
    const n = sampleCount(sign);
    let msg = 'Muestra ' + n + ' guardada. ';
    msg += n < 3 ? 'Graba ' + (3 - n) + ' más para mejores resultados.' : 'Lista para usarse.';
    if (tooClose) msg = 'Guardada, pero se parece mucho a «' + near.label + '». Marca bien la diferencia.';
    setRecStatus(msg, tooClose ? 'bad' : 'good');
    vibrate(30);
    endRecUI();
  }

  function previewSign() {
    const s = currentSign;
    if (!s || !sampleCount(s)) return;
    const clip = clipOf(s, s.label, 0);
    const tl = buildTimeline([clip]);
    // deja la última pose medio segundo antes de volver a la cámara
    const last = tl[tl.length - 1];
    const endFrame = last.kind === 'seq' ? last.frames[last.frames.length - 1] : last.f;
    tl.push({ t0: last.t1, t1: last.t1 + 600, kind: 'hold', f: endFrame, ci: 0 });
    previewPlayer.play(tl, { speed: 1, mirror: false });
    setRecStatus('Así quedó tu última muestra.');
  }

  // ------------------------------------------------------------ hoja de seña
  let armedType = null;
  let armedClear = false;
  let armedDelete = false;

  function disarm() {
    armedType = null; armedClear = false; armedDelete = false;
    $('#btnClearSamples').classList.remove('armed');
    $('#btnClearSamples').textContent = 'Borrar muestras';
    $('#btnDeleteSign').classList.remove('armed');
    $('#btnDeleteSign').textContent = 'Quitar palabra';
  }

  function updateSheet() {
    const s = currentSign;
    if (!s) return;
    $('#sheetKind').textContent = s.kind === 'letter' ? 'Letra del abecedario' : 'Palabra o frase';
    $('#sheetTitle').textContent = s.label;
    setRadio($('#typeControl'), 'type', s.type);
    const n = sampleCount(s);
    $('#sampleCount').textContent = n === 1 ? '1 muestra' : n + ' muestras';
    $('#btnPreview').disabled = !n || rec.busy;
    $('#btnClearSamples').hidden = !n;
    $('#btnDeleteSign').hidden = s.kind !== 'word';
  }

  async function openSign(id) {
    const s = findSign(id);
    if (!s) return;
    currentSign = s;
    disarm();
    updateSheet();
    setRecStatus(s.type === 'static'
      ? 'Forma la seña y toca «Grabar muestra». Grabo un segundo con la mano quieta.'
      : 'Toca «Grabar muestra» y haz la seña con su movimiento cuando termine la cuenta.');
    const dlg = $('#signSheet');
    if (!dlg.open) dlg.showModal();
    seg.reset();
    await startCamera();
  }

  function closeSheetCleanup() {
    rec.active = false;
    rec.busy = false;
    $('#recDot').hidden = true;
    $('#countdown').hidden = true;
    $('#btnRecord').disabled = false;
    previewPlayer.stop();
    currentSign = null;
    seg.reset();
    if (currentTab !== 'traducir') stopCamera();
  }

  // ------------------------------------------------------------ entrenar (lista)
  function renderTraining() {
    const grid = $('#letterGrid');
    grid.textContent = '';
    const letters = signs.filter((s) => s.kind === 'letter');
    const words = signs.filter((s) => s.kind === 'word');
    for (const s of letters) {
      const n = sampleCount(s);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tile' + (n >= 3 ? ' ready' : n ? ' some' : '');
      b.dataset.id = s.id;
      b.setAttribute('aria-label', s.label + ', ' + n + (n === 1 ? ' muestra' : ' muestras') + (s.type === 'dynamic' ? ', con movimiento' : ''));
      const lab = document.createElement('span');
      lab.className = 't-label';
      lab.textContent = s.label;
      const dots = document.createElement('span');
      dots.className = 't-dots';
      for (let i = 0; i < 3; i++) { const d = document.createElement('i'); if (i < n) d.className = 'on'; dots.append(d); }
      b.append(lab, dots);
      if (s.type === 'dynamic') { const m = document.createElement('span'); m.className = 't-mov'; b.append(m); }
      grid.append(b);
    }
    const list = $('#wordList');
    list.textContent = '';
    for (const s of words) {
      const n = sampleCount(s);
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'word-row' + (n >= 3 ? ' ready' : '');
      b.dataset.id = s.id;
      const l = document.createElement('span'); l.className = 'w-label'; l.textContent = s.label;
      const t = document.createElement('span'); t.className = 'w-type'; t.textContent = s.type === 'dynamic' ? 'Con movimiento' : 'Mano quieta';
      const c = document.createElement('span'); c.className = 'w-count'; c.textContent = n;
      c.setAttribute('aria-label', n + (n === 1 ? ' muestra' : ' muestras'));
      b.append(l, t, c);
      li.append(b);
      list.append(li);
    }
    const lr = letters.filter((s) => sampleCount(s) > 0).length;
    const wr = words.filter((s) => sampleCount(s) > 0).length;
    $('#progLetters').textContent = lr + ' de ' + letters.length;
    $('#progWords').textContent = wr + ' de ' + words.length;
    $('#barLetters').style.width = (letters.length ? (100 * lr) / letters.length : 0) + '%';
    $('#barWords').style.width = (words.length ? (100 * wr) / words.length : 0) + '%';
  }

  // ------------------------------------------------------------ respaldo
  function backupJSON() {
    return JSON.stringify({ app: 'senas-en-vivo', version: 1, exportedAt: new Date().toISOString(), signs });
  }

  function importBackup(raw) {
    let data;
    try { data = JSON.parse(raw); } catch (e) { toast('Ese texto no es un respaldo válido.'); return; }
    const list = data && Array.isArray(data.signs) ? data.signs : null;
    if (!list) { toast('Ese archivo no es un respaldo de Señas en Vivo.'); return; }
    let added = 0;
    for (const s of list) {
      if (!s || typeof s.label !== 'string' || !['letter', 'word'].includes(s.kind) || !Array.isArray(s.samples)) continue;
      const type = s.type === 'static' ? 'static' : 'dynamic';
      const samples = s.samples.filter((sm) => sm && Array.isArray(sm.frames) && sm.frames.length &&
        sm.frames.every((f) => Array.isArray(f) && f.length === C.FRAME_LEN && f.every((v) => typeof v === 'number' && isFinite(v))));
      const key = C.norm(s.label);
      let target = signs.find((x) => x.kind === s.kind && C.norm(x.label) === key);
      if (!target) {
        if (s.kind === 'letter') continue;
        target = { id: 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), label: s.label.slice(0, 40), kind: 'word', type, samples: [] };
        signs.push(target);
      }
      if (samples.length) { target.type = type; target.samples = samples.map((sm) => ({ frames: sm.frames, dur: Number(sm.dur) || 0, at: Number(sm.at) || Date.now() })); added++; }
    }
    persist();
    rebuildRecognizer();
    renderTraining();
    toast(added ? 'Importé ' + added + (added === 1 ? ' seña' : ' señas') + '.' : 'El respaldo no traía muestras nuevas.');
  }

  async function exportBackup() {
    const json = backupJSON();
    const name = 'senas-en-vivo-' + new Date().toISOString().slice(0, 10) + '.json';
    try {
      const file = new File([json], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Respaldo de Señas en Vivo' });
        return;
      }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    toast('Si no se descargó, usa «Copiar respaldo».');
  }

  async function copyText(t, okMsg) {
    try { await navigator.clipboard.writeText(t); toast(okMsg); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
      ta.remove();
      toast(ok ? okMsg : 'No pude copiar. Mantén presionado el texto para copiarlo.');
    }
  }

  // ------------------------------------------------------------ pestañas
  let currentTab = 'traducir';
  function setTab(tab) {
    currentTab = tab;
    for (const t of ['traducir', 'senas', 'entrenar']) {
      $('#view-' + t).hidden = t !== tab;
      const b = $('#tab-' + t);
      if (t === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    }
    seg.reset();
    showCandidate(null);
    if (tab === 'traducir') {
      if (prefs.camOn) startCamera();
    } else if (!$('#signSheet').open) {
      stopCamera();
    }
    if (tab === 'senas') { avatarPlayer.mirror = prefs.mirror; if (!avatarPlayer.playing) avatarPlayer.idle(); }
    if (tab === 'entrenar') renderTraining();
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------ eventos
  function bind() {
    document.querySelectorAll('.tabbar [data-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
    document.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.goto)));

    $('#btnCamOn').addEventListener('click', () => startCamera());
    $('#btnFlip').addEventListener('click', flipCamera);
    $('#hudStatus').addEventListener('click', () => { if (modelState === 'error') { modelState = 'idle'; loadModel(); } });

    $('#modeControl').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mode]');
      if (!b) return;
      prefs.mode = b.dataset.mode; savePrefs();
      setRadio($('#modeControl'), 'mode', prefs.mode);
      rebuildRecognizer();
      seg.reset();
    });

    $('#btnSpeak').addEventListener('click', () => speak(text));
    $('#btnSpace').addEventListener('click', () => { if (text && !/\s$/.test(text)) text += ' '; freshToken = ''; lastStatic = null; renderTranscript(); });
    $('#btnBack').addEventListener('click', () => { text = text.replace(/(\s+|.)$/u, ''); freshToken = ''; lastStatic = null; renderTranscript(); });
    $('#btnCopy').addEventListener('click', () => { if (text.trim()) copyText(text.trim(), 'Texto copiado'); else toast('No hay texto para copiar'); });
    $('#btnClear').addEventListener('click', () => { text = ''; freshToken = ''; lastStatic = null; renderTranscript(); });

    // texto → señas
    $('#composeForm').addEventListener('submit', (e) => { e.preventDefault(); playText(); });
    $('#composeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); playText(); } });
    $('#speed').addEventListener('input', (e) => { prefs.speed = Number(e.target.value); $('#speedOut').textContent = prefs.speed.toFixed(1) + '×'; savePrefs(); });
    $('#mirror').addEventListener('change', (e) => { prefs.mirror = e.target.checked; avatarPlayer.mirror = prefs.mirror; savePrefs(); if (!avatarPlayer.playing) avatarPlayer.idle(); });

    // entrenar
    $('#letterGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) openSign(b.dataset.id); });
    $('#wordList').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) openSign(b.dataset.id); });
    $('#addWordForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#newWord');
      const label = input.value.trim().replace(/\s+/g, ' ');
      if (!label) return;
      if (!/[a-zA-ZÀ-ÿñÑ]/.test(label)) { toast('Escribe una palabra con letras.'); return; }
      const key = C.norm(label);
      const dup = signs.find((s) => s.kind === 'word' && C.norm(s.label) === key);
      if (dup) { toast('«' + dup.label + '» ya está en la lista.'); openSign(dup.id); return; }
      const s = { id: 'c-' + Date.now().toString(36), label: label.charAt(0).toUpperCase() + label.slice(1), kind: 'word', type: 'dynamic', samples: [] };
      signs.push(s);
      input.value = '';
      persist(); renderTraining(); openSign(s.id);
    });

    // hoja de seña
    const sheet = $('#signSheet');
    sheet.addEventListener('close', closeSheetCleanup);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
    $('#btnRecord').addEventListener('click', startRecording);
    $('#btnPreview').addEventListener('click', previewSign);
    $('#typeControl').addEventListener('click', (e) => {
      const b = e.target.closest('[data-type]');
      const s = currentSign;
      if (!b || !s || rec.busy || b.dataset.type === s.type) return;
      if (sampleCount(s) && armedType !== b.dataset.type) {
        armedType = b.dataset.type;
        setRecStatus('Cambiar el tipo borra las ' + sampleCount(s) + ' muestras. Toca otra vez para confirmar.', 'bad');
        return;
      }
      s.type = b.dataset.type;
      s.samples = [];
      armedType = null;
      persist(); rebuildRecognizer(); renderTraining(); updateSheet();
      setRecStatus(s.type === 'static' ? 'Ahora es una seña con la mano quieta.' : 'Ahora es una seña con movimiento.', 'good');
    });
    $('#btnClearSamples').addEventListener('click', () => {
      const s = currentSign;
      if (!s) return;
      if (!armedClear) { armedClear = true; $('#btnClearSamples').classList.add('armed'); $('#btnClearSamples').textContent = '¿Borrar? Toca otra vez'; return; }
      s.samples = [];
      disarm();
      persist(); rebuildRecognizer(); renderTraining(); updateSheet();
      setRecStatus('Muestras borradas.', 'good');
    });
    $('#btnDeleteSign').addEventListener('click', () => {
      const s = currentSign;
      if (!s || s.kind !== 'word') return;
      if (!armedDelete) { armedDelete = true; $('#btnDeleteSign').classList.add('armed'); $('#btnDeleteSign').textContent = '¿Quitar? Toca otra vez'; return; }
      signs = signs.filter((x) => x !== s);
      persist(); rebuildRecognizer(); renderTraining();
      sheet.close();
      toast('«' + s.label + '» quitada de la lista.');
    });

    // ajustes
    const settings = $('#settingsSheet');
    $('#btnSettings').addEventListener('click', () => settings.showModal());
    settings.addEventListener('click', (e) => { if (e.target === settings) settings.close(); });
    $('#handControl').addEventListener('click', (e) => {
      const b = e.target.closest('[data-hand]');
      if (!b) return;
      prefs.hand = b.dataset.hand; savePrefs();
      setRadio($('#handControl'), 'hand', prefs.hand);
    });
    $('#sens').addEventListener('input', (e) => {
      prefs.sens = Number(e.target.value); savePrefs();
      sensLabel();
      rebuildRecognizer();
    });
    $('#btnExport').addEventListener('click', exportBackup);
    $('#btnCopyBackup').addEventListener('click', () => copyText(backupJSON(), 'Respaldo copiado. Pégalo en una nota o mensaje para guardarlo.'));
    $('#importFile').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      importBackup(await f.text());
      e.target.value = '';
    });
    $('#btnImportText').addEventListener('click', () => {
      const t = $('#importText').value.trim();
      if (!t) { toast('Pega primero el respaldo en el cuadro.'); return; }
      importBackup(t);
      $('#importText').value = '';
    });

    // tema y tamaño
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onTheme = () => { readColors(); if (currentTab === 'senas' && !avatarPlayer.playing) avatarPlayer.idle(); };
    if (mq.addEventListener) mq.addEventListener('change', onTheme);
    new MutationObserver(onTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('resize', () => { if (currentTab === 'senas' && !avatarPlayer.playing) avatarPlayer.idle(); });

    // ahorra batería: apaga la cámara cuando la app pasa a segundo plano
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (cam.stream) { stopCamera(); cam.resume = true; } }
      else if (cam.resume) { cam.resume = false; if (currentTab === 'traducir' || $('#signSheet').open) startCamera(); }
    });
  }

  function sensLabel() {
    $('#sensOut').textContent = prefs.sens < 0.85 ? 'Estricta' : prefs.sens > 1.15 ? 'Flexible' : 'Normal';
  }

  // ------------------------------------------------------------ inicio
  async function init() {
    readColors();
    await loadNativeRuntime();
    const saved = await Store.get('signs');
    signs = Array.isArray(saved) && saved.length ? saved : defaultSigns();
    for (const l of LETTERS) {
      if (!signs.some((s) => s.kind === 'letter' && s.label === l)) {
        signs.push({ id: 'l-' + l, label: l, kind: 'letter', type: DYN_LETTERS.has(l) ? 'dynamic' : 'static', samples: [] });
      }
    }

    avatarPlayer = new Player($('#avatarCanvas'));
    previewPlayer = new Player($('#recCanvas'));

    setRadio($('#modeControl'), 'mode', prefs.mode);
    setRadio($('#handControl'), 'hand', prefs.hand);
    $('#sens').value = prefs.sens; sensLabel();
    $('#speed').value = prefs.speed; $('#speedOut').textContent = Number(prefs.speed).toFixed(1) + '×';
    $('#mirror').checked = !!prefs.mirror;

    bind();
    setupDictation();
    rebuildRecognizer();
    renderTranscript();
    renderTraining();
    setTab('traducir');
    requestAnimationFrame(loop);
  }

  init();
})();
