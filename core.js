// JalDrishti core engine: card layout, strip simulator, colour calibration,
// pad classification, fake-photo detection. Pure JS, runs in browser and Node.
(function (root) {
  'use strict';
  const W = 800, H = 500; // normalised card size

  // Reference patches printed on the JalDrishti colour card (true sRGB).
  const REFS = [
    { name: 'white', rgb: [245, 245, 245] },
    { name: 'grey', rgb: [128, 128, 128] },
    { name: 'black', rgb: [30, 30, 30] },
    { name: 'red', rgb: [200, 40, 45] },
    { name: 'green', rgb: [45, 160, 70] },
    { name: 'blue', rgb: [40, 70, 190] },
    { name: 'yellow', rgb: [235, 200, 40] },
    { name: 'cyan', rgb: [40, 170, 200] }
  ];
  // Six-pad drinking-water strip. Limits follow BIS IS 10500:2012.
  // levels: value, colour on the manufacturer chart, safe flag.
  const PADS = [
    { key: 'ph', name: 'pH', unit: '', levels: [
      { v: 5.0, rgb: [232, 120, 50], safe: false }, { v: 6.0, rgb: [236, 170, 55], safe: false },
      { v: 7.0, rgb: [190, 190, 70], safe: true }, { v: 8.0, rgb: [110, 160, 90], safe: true },
      { v: 9.0, rgb: [60, 110, 120], safe: false }] },
    { key: 'hardness', name: 'Total hardness', unit: 'mg/L', levels: [
      { v: 0, rgb: [60, 110, 170], safe: true }, { v: 120, rgb: [100, 100, 160], safe: true },
      { v: 250, rgb: [140, 90, 150], safe: true }, { v: 425, rgb: [170, 80, 130], safe: false },
      { v: 1000, rgb: [190, 70, 100], safe: false }] },
    { key: 'iron', name: 'Iron', unit: 'mg/L', levels: [
      { v: 0, rgb: [240, 235, 215], safe: true }, { v: 0.3, rgb: [235, 205, 180], safe: true },
      { v: 1, rgb: [225, 165, 150], safe: true }, { v: 3, rgb: [200, 120, 125], safe: false },
      { v: 10, rgb: [165, 75, 100], safe: false }] },
    { key: 'nitrate', name: 'Nitrate', unit: 'mg/L', levels: [
      { v: 0, rgb: [245, 240, 230], safe: true }, { v: 10, rgb: [240, 215, 220], safe: true },
      { v: 25, rgb: [230, 180, 200], safe: true }, { v: 50, rgb: [215, 135, 175], safe: false },
      { v: 100, rgb: [190, 85, 150], safe: false }] },
    { key: 'chlorine', name: 'Free chlorine', unit: 'mg/L', levels: [
      { v: 0, rgb: [245, 245, 240], safe: true }, { v: 0.5, rgb: [225, 215, 235], safe: true },
      { v: 1, rgb: [200, 180, 225], safe: true }, { v: 3, rgb: [165, 130, 205], safe: false },
      { v: 10, rgb: [120, 80, 175], safe: false }] },
    { key: 'fluoride', name: 'Fluoride', unit: 'mg/L', levels: [
      { v: 0, rgb: [215, 75, 90], safe: true }, { v: 0.5, rgb: [220, 115, 110], safe: true },
      { v: 1, rgb: [225, 155, 135], safe: true }, { v: 1.5, rgb: [230, 190, 160], safe: false },
      { v: 3, rgb: [235, 220, 190], safe: false }] }
  ];
  // Geometry on the normalised card.
  const REF_RECTS = REFS.map((r, i) => ({ x: 40 + i * 92, y: 40, w: 76, h: 76 }));
  const STRIP = { x: 40, y: 230, w: 720, h: 90 };
  const PAD_RECTS = PADS.map((p, i) => ({ x: 70 + i * 115, y: 245, w: 60, h: 60 }));
  // white strip area beside each pad, used as local white reference
  const LOCAL_WHITE = PADS.map((p, i) => ({ x: 70 + i * 115 + 66, y: 250, w: 30, h: 50 }));

  // ---------- colour maths ----------
  const toLin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const toSrgb = l => { l = Math.max(0, Math.min(1, l)); return 255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * Math.pow(l, 1 / 2.4) - 0.055); };
  function rgb2lab(rgb) {
    const [r, g, b] = rgb.map(toLin);
    let X = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    let Y = (r * 0.2126 + g * 0.7152 + b * 0.0722);
    let Z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    X = f(X); Y = f(Y); Z = f(Z);
    return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
  }
  const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  // ---------- seeded RNG ----------
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  // ---------- image helpers (img = {w,h,data:Uint8ClampedArray RGBA}) ----------
  function newImg(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  function fill(img, rect, rgb) {
    for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) {
      const i = (y * img.width + x) * 4; img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255;
    }
  }
  // Median colour of the central part of a rect (robust to small misalignment).
  function sample(img, rect, sx, sy) {
    sx = sx || img.width / W; sy = sy || img.height / H;
    const x0 = Math.round((rect.x + rect.w * 0.25) * sx), x1 = Math.round((rect.x + rect.w * 0.75) * sx);
    const y0 = Math.round((rect.y + rect.h * 0.25) * sy), y1 = Math.round((rect.y + rect.h * 0.75) * sy);
    const R = [], G = [], B = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = (y * img.width + x) * 4; R.push(img.data[i]); G.push(img.data[i + 1]); B.push(img.data[i + 2]);
    }
    const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
    return [med(R), med(G), med(B)];
  }

  // ---------- card renderer (true colours) ----------
  function renderCard(levelIdx) {
    const img = newImg(W, H);
    fill(img, { x: 0, y: 0, w: W, h: H }, [250, 250, 248]);
    // corner markers
    [[0, 0], [W - 30, 0], [0, H - 30], [W - 30, H - 30]].forEach(([x, y]) => fill(img, { x, y, w: 30, h: 30 }, [20, 20, 20]));
    REF_RECTS.forEach((r, i) => fill(img, r, REFS[i].rgb));
    fill(img, STRIP, [244, 244, 242]);
    PAD_RECTS.forEach((r, i) => fill(img, r, PADS[i].levels[levelIdx[i]].rgb));
    return img;
  }

  // ---------- lighting simulator ----------
  // Applies the things that fool the human eye: dim light, yellow/blue bulbs,
  // gamma, a shadow across the card, and sensor noise.
  function applyLighting(img, r, strength) {
    strength = strength == null ? 1 : strength;
    const out = newImg(img.width, img.height);
    const k = strength;
    const bright = 1 - k * (0.45 * r());                 // up to 45% darker
    const tint = (r() - 0.5) * 2 * k;                    // -1 blue bulb .. +1 yellow bulb
    const gain = [bright * (1 + 0.28 * tint), bright * (1 + 0.04 * tint), bright * (1 - 0.32 * tint)];
    const gamma = 1 + k * (r() - 0.5) * 0.5;
    const shAng = r() * Math.PI * 2, shAmt = k * 0.3 * r();
    const noise = 1 + k * 6 * r();
    const cx = Math.cos(shAng), cy = Math.sin(shAng);
    // pow(l*g*s, gamma) = pow(l*g, gamma) * pow(s, gamma): precompute lookup tables
    const lut = [0, 1, 2].map(c => { const t = new Float32Array(256); for (let v = 0; v < 256; v++) t[v] = Math.pow(toLin(v) * gain[c], gamma); return t; });
    const OUTN = 4096, outLut = new Float32Array(OUTN + 1); for (let k = 0; k <= OUTN; k++) outLut[k] = toSrgb(k / OUTN);
    const nz = new Float32Array(4099); for (let k = 0; k < nz.length; k++) nz[k] = gauss(r) * noise;
    let nk = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      const i = (y * img.width + x) * 4;
      const t = ((x / img.width - 0.5) * cx + (y / img.height - 0.5) * cy) + 0.5; // 0..1
      const sg = Math.pow(1 - shAmt * Math.max(0, Math.min(1, t)), gamma);
      for (let c = 0; c < 3; c++) {
        const l = Math.min(1, lut[c][img.data[i + c]] * sg);
        out.data[i + c] = outLut[(l * OUTN) | 0] + nz[nk++ % 4099];
      }
      out.data[i + 3] = 255;
    }
    return out;
  }

  // ---------- calibration: least-squares affine map in linear RGB ----------
  function solve(A, b) { // Gaussian elimination, A n×n
    const n = A.length; const M = A.map((row, i) => row.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      if (Math.abs(M[c][c]) < 1e-12) return null;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((row, i) => row[n] / row[i]);
  }
  function fitCalibration(observed) { // observed: array of sRGB for REFS
    const X = observed.map(o => o.map(toLin).concat([1]));
    const coef = [0, 1, 2].map(ch => {
      const y = REFS.map(r => toLin(r.rgb[ch]));
      const XtX = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => X.reduce((s, row) => s + row[i] * row[j], 0) + (i === j ? 1e-6 : 0)));
      const Xty = [0, 1, 2, 3].map(i => X.reduce((s, row, k) => s + row[i] * y[k], 0));
      return solve(XtX, Xty);
    });
    if (coef.some(c => !c)) return null;
    return rgb => { const v = rgb.map(toLin).concat([1]); return coef.map(c => toSrgb(c[0] * v[0] + c[1] * v[1] + c[2] * v[2] + c[3] * v[3])); };
  }

  // ---------- reader ----------
  // calibrate=false is the "reading by eye" baseline: compare raw colour to chart.
  function readCard(img, opts) {
    opts = opts || {};
    const calibrate = opts.calibrate !== false;
    const sx = img.width / W, sy = img.height / H;
    const refObs = REF_RECTS.map(r => sample(img, r, sx, sy));
    const cal = calibrate ? fitCalibration(refObs) : (c => c);
    if (!cal) return { ok: false, reason: 'Could not see the colour card clearly. Retake the photo.' };
    // sanity: white must be brighter than black on the card
    const wl = rgb2lab(refObs[0])[0], bl = rgb2lab(refObs[2])[0];
    if (wl - bl < 25) return { ok: false, reason: 'Too dark or card not in frame. Move to better light and retake.' };
    const whiteTrue = REFS[0].rgb;
    const results = PADS.map((pad, i) => {
      let c = cal(sample(img, PAD_RECTS[i], sx, sy));
      if (calibrate) { // local white correction for shadows across the card
        const lw = cal(sample(img, LOCAL_WHITE[i], sx, sy));
        const stripWhite = [244, 244, 242];
        c = c.map((v, ch) => toSrgb(toLin(v) * toLin(stripWhite[ch]) / Math.max(1e-4, toLin(lw[ch]))));
      }
      const lab = rgb2lab(c);
      const d = pad.levels.map(l => dE(lab, rgb2lab(l.rgb)));
      const order = d.map((x, k) => [x, k]).sort((a, b) => a[0] - b[0]);
      const best = order[0], second = order[1];
      const confidence = Math.max(0, Math.min(1, (second[0] - best[0]) / (second[0] + 1e-6)));
      const level = pad.levels[best[1]];
      return { key: pad.key, name: pad.name, unit: pad.unit, index: best[1], value: level.v, safe: level.safe,
        dE: +best[0].toFixed(1), confidence: +confidence.toFixed(2), unclear: best[0] > 18 || confidence < 0.08, rgb: c.map(Math.round) };
    });
    const unsafe = results.filter(r => !r.safe);
    const unclear = results.filter(r => r.unclear);
    return { ok: true, results, unsafe: unsafe.length > 0, unclear: unclear.length > 0, unsafeKeys: unsafe.map(r => r.key) };
  }

  // ---------- fake-photo check: difference hash ----------
  function dHash(img, gw, gh) {
    gw = gw || 9; gh = gh || 8; const g = [];
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const x0 = Math.floor(x * img.width / gw), x1 = Math.floor((x + 1) * img.width / gw);
      const y0 = Math.floor(y * img.height / gh), y1 = Math.floor((y + 1) * img.height / gh);
      let s = 0, n = 0;
      for (let yy = y0; yy < y1; yy += 2) for (let xx = x0; xx < x1; xx += 2) {
        const i = (yy * img.width + xx) * 4; s += 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2]; n++;
      }
      g.push(s / n);
    }
    let bits = '';
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw - 1; x++) bits += g[y * gw + x] > g[y * gw + x + 1] ? '1' : '0';
    return bits;
  }
  const hamming = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; };
  function isDuplicate(hash, previous, thr) { thr = thr == null ? 4 : thr; return previous.some(p => hamming(hash, p) <= thr); }
  // Fingerprint = fine structure hash + raw colours at every sampled patch.
  // A re-used photo matches on both; a new photo of the same card does not,
  // because light, angle and sensor noise always shift the raw colours.
  function fingerprint(img) {
    const sx = img.width / W, sy = img.height / H;
    const sig = REF_RECTS.concat(PAD_RECTS).map(r => sample(img, r, sx, sy)).flat();
    return { h: dHash(img, 17, 16), sig };
  }
  function isReused(fp, previous) {
    return previous.some(p => p && p.h && hamming(fp.h, p.h) <= 8 && p.sig.length === fp.sig.length &&
      Math.max(...fp.sig.map((v, i) => Math.abs(v - p.sig[i]))) <= 3);
  }

  // ---------- distance for GPS check ----------
  function metres(a, b) {
    const R = 6371000, t = Math.PI / 180;
    const dLa = (b.lat - a.lat) * t, dLo = (b.lng - a.lng) * t;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  // ---------- simulated test set ----------
  function makeSample(seed, opts) {
    opts = opts || {};
    const r = rng(seed);
    const levelIdx = opts.levelIdx || PADS.map(p => Math.floor(r() * p.levels.length));
    const img = applyLighting(renderCard(levelIdx), r, opts.strength);
    return { img, levelIdx };
  }

  root.JD = { W, H, REFS, PADS, REF_RECTS, PAD_RECTS, STRIP, LOCAL_WHITE, renderCard, applyLighting,
    readCard, dHash, hamming, isDuplicate, fingerprint, isReused, metres, makeSample, rng, rgb2lab };
})(typeof window !== 'undefined' ? window : globalThis);
