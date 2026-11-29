/*
 * Señas en Vivo · núcleo de reconocimiento
 * Convierte los puntos de la mano (MediaPipe) en vectores, segmenta el
 * movimiento y clasifica señas estáticas (k-NN) y con movimiento (DTW).
 * Funciona en el navegador (window.LSMCore) y en Node (module.exports) para pruebas.
 */
(function (root) {
  'use strict';

  const N_LM = 21;
  const SHAPE = 63;          // 21 puntos × (x, y, z)
  const HAND = 66;           // forma (63) + posición x, y + tamaño
  const FRAME_LEN = 133;     // mano principal (66) + segunda mano (66) + bandera
  const H1 = 66;             // inicio de la segunda mano
  const HAS2 = 132;          // índice de la bandera "hay segunda mano"
  const SEQ_N = 20;          // cuadros por seña con movimiento (remuestreo)

  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]
  ];

  // ---------------------------------------------------------------- vectores

  function writeHand(f, off, lms, aspect) {
    const w = lms[0];
    const dx = (lms[9].x - w.x) * aspect;
    const dy = lms[9].y - w.y;
    const scale = Math.hypot(dx, dy) || 1e-3;
    for (let i = 0; i < N_LM; i++) {
      const p = lms[i];
      f[off + i * 3] = ((p.x - w.x) * aspect) / scale;
      f[off + i * 3 + 1] = (p.y - w.y) / scale;
      f[off + i * 3 + 2] = (((p.z || 0) - (w.z || 0)) * aspect) / scale * 0.5;
    }
    f[off + 63] = (w.x - 0.5) * aspect;   // posición de la muñeca (unidades de alto de imagen)
    f[off + 64] = w.y - 0.5;
    f[off + 65] = scale;                  // tamaño de la palma
  }

  /**
   * hands: [{ lms: [{x,y,z}×21], label: 'Left' | 'Right' }]
   * aspect: ancho / alto del video
   * dominant: 'right' | 'left' — qué etiqueta va primero cuando hay dos manos
   */
  function buildFrame(hands, aspect, dominant) {
    if (!hands || !hands.length) return null;
    let a = hands[0];
    let b = hands[1] || null;
    if (b) {
      const want = dominant === 'left' ? 'Left' : 'Right';
      if (a.label !== want && b.label === want) { const t = a; a = b; b = t; }
    }
    const f = new Array(FRAME_LEN).fill(0);
    writeHand(f, 0, a.lms, aspect || 4 / 3);
    if (b) { writeHand(f, H1, b.lms, aspect || 4 / 3); f[HAS2] = 1; }
    return f;
  }

  function roundFrame(f) {
    return f.map((v) => Math.round(v * 1000) / 1000);
  }

  function averageFrames(frames) {
    const out = new Array(FRAME_LEN).fill(0);
    if (!frames.length) return out;
    for (const f of frames) for (let i = 0; i < FRAME_LEN; i++) out[i] += f[i];
    for (let i = 0; i < FRAME_LEN; i++) out[i] /= frames.length;
    out[HAS2] = out[HAS2] >= 0.5 ? 1 : 0;
    return out;
  }

  function lerpFrame(a, b, t) {
    const out = new Array(FRAME_LEN);
    for (let i = 0; i < FRAME_LEN; i++) out[i] = a[i] + (b[i] - a[i]) * t;
    return out;
  }

  function resample(frames, n) {
    n = n || SEQ_N;
    if (frames.length === 1) return Array.from({ length: n }, () => frames[0].slice());
    const out = [];
    for (let k = 0; k < n; k++) {
      const pos = (k * (frames.length - 1)) / (n - 1);
      const i = Math.floor(pos);
      const t = pos - i;
      const a = frames[i];
      const b = frames[Math.min(i + 1, frames.length - 1)];
      const f = lerpFrame(a, b, t);
      f[HAS2] = (t < 0.5 ? a[HAS2] : b[HAS2]);
      out.push(f);
    }
    return out;
  }

  // ---------------------------------------------------------------- distancias

  function shapeDist(a, ao, b, bo) {
    let s = 0;
    for (let i = 0; i < SHAPE; i++) { const d = a[ao + i] - b[bo + i]; s += d * d; }
    return Math.sqrt(s / N_LM);
  }

  function staticDist(a, b) {
    let d = shapeDist(a, 0, b, 0);
    const ha = a[HAS2] > 0.5;
    const hb = b[HAS2] > 0.5;
    if (ha && hb) d = (d + shapeDist(a, H1, b, H1)) / 2;
    else if (ha !== hb) d += 0.35;
    return d;
  }

  function motion(a, b) {
    let m = shapeDist(a, 0, b, 0) + 3 * Math.hypot(a[63] - b[63], a[64] - b[64]);
    if (a[HAS2] > 0.5 && b[HAS2] > 0.5) {
      m += 0.5 * (shapeDist(a, H1, b, H1) + 3 * Math.hypot(a[H1 + 63] - b[H1 + 63], a[H1 + 64] - b[H1 + 64]));
    }
    return m;
  }

  function prepSeq(frames) {
    const f = frames.length === SEQ_N ? frames : resample(frames, SEQ_N);
    let x0 = 0, y0 = 0, x1 = 0, y1 = 0, n1 = 0;
    for (const fr of f) {
      x0 += fr[63]; y0 += fr[64];
      if (fr[HAS2] > 0.5) { x1 += fr[H1 + 63]; y1 += fr[H1 + 64]; n1++; }
    }
    return { f, m: { x0: x0 / f.length, y0: y0 / f.length, x1: n1 ? x1 / n1 : 0, y1: n1 ? y1 / n1 : 0 } };
  }

  function dynFrameDist(a, am, b, bm) {
    let d = shapeDist(a, 0, b, 0);
    const rel = Math.hypot((a[63] - am.x0) - (b[63] - bm.x0), (a[64] - am.y0) - (b[64] - bm.y0));
    const abs = Math.hypot(a[63] - b[63], a[64] - b[64]);
    d += 0.9 * rel + 0.25 * abs;
    const ha = a[HAS2] > 0.5;
    const hb = b[HAS2] > 0.5;
    if (ha && hb) {
      d += 0.7 * shapeDist(a, H1, b, H1)
        + 0.6 * Math.hypot((a[H1 + 63] - am.x1) - (b[H1 + 63] - bm.x1), (a[H1 + 64] - am.y1) - (b[H1 + 64] - bm.y1))
        + 0.2 * Math.hypot(a[H1 + 63] - b[H1 + 63], a[H1 + 64] - b[H1 + 64]);
    } else if (ha !== hb) {
      d += 0.4;
    }
    return d;
  }

  function dtw(A, B, band) {
    const n = A.f.length;
    const m = B.f.length;
    band = band == null ? 4 : band;
    const W = m + 1;
    const D = new Float64Array((n + 1) * W).fill(Infinity);
    D[0] = 0;
    for (let i = 1; i <= n; i++) {
      const jLo = Math.max(1, i - band);
      const jHi = Math.min(m, i + band);
      for (let j = jLo; j <= jHi; j++) {
        const c = dynFrameDist(A.f[i - 1], A.m, B.f[j - 1], B.m);
        D[i * W + j] = c + Math.min(D[(i - 1) * W + j], D[i * W + j - 1], D[(i - 1) * W + j - 1]);
      }
    }
    return D[n * W + m] / Math.max(n, m);
  }

  // ---------------------------------------------------------------- segmentación

  class Segmenter {
    constructor(opts) {
      this.o = Object.assign({
        moveT: 1.2,      // velocidad (unidades/seg) para considerar que la mano se mueve
        stillMs: 240,    // quietud que cierra un movimiento
        holdMs: 420,     // quietud que dispara una seña estática
        gapMs: 1000,     // ausencia de manos que separa palabras
        minSegMs: 280,
        maxSegMs: 4000,
        pre: 3,
        velMs: 120
      }, opts || {});
      this.reset();
    }

    reset() {
      this.prev = null; this.prevT = 0; this.v = 0; this.smooth = null; this.hist = [];
      this.inSeg = false; this.seg = []; this.segT0 = 0;
      this.stillSince = null; this.holdFired = false;
      this.absentSince = null; this.gapFired = true;
      this.recent = [];
    }

    push(f, t) {
      const ev = [];
      if (!f) {
        if (this.absentSince == null) this.absentSince = t;
        if (this.inSeg) ev.push(...this._close(t));
        if (!this.gapFired && t - this.absentSince >= this.o.gapMs) { this.gapFired = true; ev.push({ type: 'gap' }); }
        this.prev = null; this.stillSince = null; this.holdFired = false; this.v = 0; this.recent = []; this.hist = [];
        return ev;
      }
      this.absentSince = null; this.gapFired = false;
      // velocidad medida sobre ~120 ms de cuadros suavizados: el temblor de los puntos no cuenta como movimiento
      this.smooth = this.prev ? lerpFrame(this.smooth, f, 0.5) : f.slice();
      this.hist.push({ t, f: this.smooth });
      while (this.hist.length > 2 && t - this.hist[1].t >= this.o.velMs) this.hist.shift();
      const ref = this.hist[0];
      const dt = (t - ref.t) / 1000;
      this.v = dt >= this.o.velMs / 2000 ? motion(ref.f, this.smooth) / dt : 0;
      this.prev = f; this.prevT = t;
      this.recent.push(f);
      if (this.recent.length > this.o.pre) this.recent.shift();

      if (this.v > this.o.moveT) {
        this.stillSince = null; this.holdFired = false;
        if (!this.inSeg) {
          this.inSeg = true; this.seg = this.recent.slice(); this.segT0 = t;
          ev.push({ type: 'move' });
        } else {
          this.seg.push(f);
          if (t - this.segT0 > this.o.maxSegMs) { this.inSeg = false; this.seg = []; }
        }
      } else {
        if (this.stillSince == null) this.stillSince = t;
        if (this.inSeg) {
          this.seg.push(f);
          if (t - this.stillSince >= this.o.stillMs) ev.push(...this._close(t));
        }
        if (!this.inSeg && !this.holdFired && t - this.stillSince >= this.o.holdMs) {
          this.holdFired = true;
          ev.push({ type: 'hold', frame: averageFrames(this.recent) });
        }
      }
      return ev;
    }

    _close(t) {
      const frames = this.seg;
      const dur = t - this.segT0;
      this.inSeg = false; this.seg = [];
      if (dur >= this.o.minSegMs && frames.length >= 5) return [{ type: 'segment', frames, dur }];
      return [];
    }
  }

  // ---------------------------------------------------------------- clasificador

  const T_STATIC = 0.22;
  const T_DYN = 0.38;

  class Recognizer {
    constructor() { this.statics = []; this.dyns = []; this.sens = 1; }

    load(signs, kindFilter) {
      this.statics = []; this.dyns = [];
      for (const s of signs) {
        if (kindFilter && s.kind !== kindFilter) continue;
        for (const sm of s.samples || []) {
          if (!sm.frames || !sm.frames.length) continue;
          if (s.type === 'static') {
            for (const f of sm.frames) this.statics.push({ label: s.label, kind: s.kind, f });
          } else if (sm.frames.length >= 2) {
            this.dyns.push({ label: s.label, kind: s.kind, seq: prepSeq(sm.frames) });
          }
        }
      }
      return this;
    }

    get hasStatic() { return this.statics.length > 0; }
    get hasDynamic() { return this.dyns.length > 0; }

    _decide(best, T, ratioMax) {
      const list = [...best.values()].sort((a, b) => a.d - b.d);
      if (!list.length) return null;
      const top = list[0];
      const second = list[1];
      const thr = T * this.sens;
      const ratio = second ? top.d / Math.max(second.d, 1e-6) : 0;
      return {
        label: top.label,
        kind: top.kind,
        d: top.d,
        conf: Math.max(0, Math.min(1, 1 - top.d / (thr * 1.6))),
        accepted: top.d < thr && (!second || ratio < ratioMax),
        runnerUp: second ? second.label : null
      };
    }

    classifyStatic(f) {
      if (!f || !this.statics.length) return null;
      const best = new Map();
      for (const s of this.statics) {
        const d = staticDist(f, s.f);
        const cur = best.get(s.label);
        if (!cur || d < cur.d) best.set(s.label, { label: s.label, kind: s.kind, d });
      }
      return this._decide(best, T_STATIC, 0.88);
    }

    classifyDynamic(frames) {
      if (!frames || frames.length < 2 || !this.dyns.length) return null;
      const q = prepSeq(frames);
      const best = new Map();
      for (const t of this.dyns) {
        const d = dtw(q, t.seq, 4);
        const cur = best.get(t.label);
        if (!cur || d < cur.d) best.set(t.label, { label: t.label, kind: t.kind, d });
      }
      return this._decide(best, T_DYN, 0.9);
    }
  }

  // ---------------------------------------------------------------- texto

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/ñ/g, '\u0001')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\u0001/g, 'ñ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenize(s) {
    return norm(s).split(/[^a-zñ0-9]+/).filter(Boolean);
  }

  /** Divide una palabra en letras del alfabeto LSM, uniendo LL y RR cuando existan. */
  function spell(word, hasLetter) {
    const out = [];
    let i = 0;
    while (i < word.length) {
      const two = word.substr(i, 2);
      if ((two === 'll' || two === 'rr') && hasLetter(two)) { out.push(two); i += 2; }
      else { out.push(word[i]); i += 1; }
    }
    return out;
  }

  const api = {
    N_LM, SHAPE, HAND, FRAME_LEN, H1, HAS2, SEQ_N, HAND_CONNECTIONS,
    buildFrame, roundFrame, averageFrames, lerpFrame, resample,
    shapeDist, staticDist, motion, prepSeq, dtw,
    Segmenter, Recognizer, norm, tokenize, spell,
    T_STATIC, T_DYN
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LSMCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
