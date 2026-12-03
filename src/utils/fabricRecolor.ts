/**
 * Selective fabric recolouring for product images.
 *
 * Instead of tinting the whole picture, every image is segmented first:
 *  1. Background  – connected region touching the image border that matches the
 *                   (uniform) border colour, plus transparent pixels. Never touched.
 *  2. Fabric      – pixels whose hue/chroma match the dominant material colour of
 *                   the product (shading-invariant, so shadows/highlights/wrinkles
 *                   are still recognised as fabric).
 *  3. Protected   – everything else: logos, club badges, sponsor text, black
 *                   stripes, coloured patterns and graphics. Never touched.
 *
 * Only fabric pixels are recoloured. Their original lightness relative to the
 * fabric's base lightness is carried over to the new colour, so stitching, seams,
 * wrinkles, shadows, highlights and texture stay visible.
 *
 * If the segmentation is not reliable (complex photo background, fabric colour
 * identical to the background, too little fabric found, cross-origin image, …)
 * `null` is returned and callers must show the original image.
 */

const MAX_DIMENSION = 1400;
const MAX_EDGE_RATIO = 80; // boundary pixels per sqrt(area); higher = frayed, patchy mask

interface Analysis {
  width: number;
  height: number;
  data: Uint8ClampedArray; // original RGBA
  L: Float32Array; // CIE L* per pixel
  weight: Float32Array; // 0..1 fabric membership per pixel
  refL: number; // base lightness of the fabric
  refLab: [number, number, number];
}

const analysisCache = new Map<string, Promise<Analysis | null>>();
const resultCache = new Map<string, Promise<string | null>>();

// ---------- colour math ----------

const srgbToLinear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const linearToSrgb = (v: number) => {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(c * 255)));
};

const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) LIN[i] = srgbToLinear(i);

const fLab = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const fLabInv = (t: number) => {
  const t3 = t * t * t;
  return t3 > 0.008856 ? t3 : (t - 16 / 116) / 7.787;
};

function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  const lr = LIN[r], lg = LIN[g], lb = LIN[b];
  const x = (lr * 0.4124 + lg * 0.3576 + lb * 0.1805) / 0.95047;
  const y = lr * 0.2126 + lg * 0.7152 + lb * 0.0722;
  const z = (lr * 0.0193 + lg * 0.1192 + lb * 0.9505) / 1.08883;
  const fx = fLab(x), fy = fLab(y), fz = fLab(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function labToRgb(L: number, a: number, b: number): [number, number, number] {
  const fy = (L + 16) / 116;
  const fx = fy + a / 500;
  const fz = fy - b / 200;
  const x = fLabInv(fx) * 0.95047;
  const y = fLabInv(fy);
  const z = fLabInv(fz) * 1.08883;
  const lr = x * 3.2406 + y * -1.5372 + z * -0.4986;
  const lg = x * -0.9689 + y * 1.8758 + z * 0.0415;
  const lb = x * 0.0557 + y * -0.204 + z * 1.057;
  return [linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)];
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = hex.trim().replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

const deltaE = (p: [number, number, number], q: [number, number, number]) =>
  Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

const hueDiff = (h1: number, h2: number) => {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
};

/** 1 when x <= a, 0 when x >= b, smooth in between. */
const ramp = (x: number, a: number, b: number) => {
  if (x <= a) return 1;
  if (x >= b) return 0;
  const t = (x - a) / (b - a);
  return 1 - t * t * (3 - 2 * t);
};

const median = (arr: number[]) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

// ---------- image loading ----------

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

// ---------- segmentation ----------

async function analyse(src: string): Promise<Analysis | null> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(src);
  } catch {
    return null;
  }
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!nw || !nh) return null;
  const scale = Math.min(1, MAX_DIMENSION / Math.max(nw, nh));
  const width = Math.max(1, Math.round(nw * scale));
  const height = Math.max(1, Math.round(nh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, width, height);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, width, height).data; // throws on tainted (cross-origin) canvas
  } catch {
    return null;
  }
  return analysePixels(data, width, height);
}

/** Segments raw RGBA pixels into background / fabric / protected areas. */
export function analysePixels(data: Uint8ClampedArray, width: number, height: number): Analysis | null {
  const n = width * height;
  const L = new Float32Array(n);
  const A = new Float32Array(n);
  const B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const lab = rgbToLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    L[i] = lab[0];
    A[i] = lab[1];
    B[i] = lab[2];
  }
  const alphaAt = (i: number) => data[i * 4 + 3];

  // --- 1. Background: border colour must be uniform (or transparent) ---
  const borderIdx: number[] = [];
  for (let x = 0; x < width; x++) borderIdx.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) borderIdx.push(y * width, y * width + width - 1);

  const transparentBorder = borderIdx.filter((i) => alphaAt(i) < 128).length / borderIdx.length;
  const opaqueBorder = borderIdx.filter((i) => alphaAt(i) >= 128);
  let bgLab: [number, number, number] | null = null;
  if (opaqueBorder.length) {
    bgLab = [median(opaqueBorder.map((i) => L[i])), median(opaqueBorder.map((i) => A[i])), median(opaqueBorder.map((i) => B[i]))];
  }
  const BG_TOL = 8;
  const isBgColour = (i: number) =>
    alphaAt(i) < 128 || (bgLab !== null && Math.hypot(L[i] - bgLab[0], A[i] - bgLab[1], B[i] - bgLab[2]) < BG_TOL);

  const uniformBorder = borderIdx.filter(isBgColour).length / borderIdx.length;
  if (uniformBorder < 0.85 && transparentBorder < 0.85) return null; // busy photo background → unreliable

  // Flood fill from the border through background-coloured pixels.
  const bg = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  for (const i of borderIdx) {
    if (!bg[i] && isBgColour(i)) {
      bg[i] = 1;
      stack[sp++] = i;
    }
  }
  while (sp > 0) {
    const i = stack[--sp];
    const x = i % width;
    const nbs = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
    for (const j of nbs) {
      if (j >= 0 && j < n && !bg[j] && isBgColour(j)) {
        bg[j] = 1;
        stack[sp++] = j;
      }
    }
  }

  let fgCount = 0;
  for (let i = 0; i < n; i++) if (!bg[i] && alphaAt(i) >= 128) fgCount++;
  const fgFraction = fgCount / n;
  if (fgFraction < 0.04 || fgFraction > 0.97) return null;

  // --- 2. Dominant fabric colour (hue histogram for colours, lightness for neutrals) ---
  const CHROMA_MIN = 9;
  const hueBins = new Float64Array(36);
  const lightBins = new Float64Array(10);
  const step = Math.max(1, Math.floor(fgCount / 200000));
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (bg[i] || alphaAt(i) < 128) continue;
    if (k++ % step) continue;
    const C = Math.hypot(A[i], B[i]);
    if (C >= CHROMA_MIN) {
      const h = (Math.atan2(B[i], A[i]) * 180) / Math.PI + 360;
      hueBins[Math.floor(h / 10) % 36]++;
    } else {
      lightBins[Math.min(9, Math.floor(L[i] / 10))]++;
    }
  }
  let bestHue = -1, bestHueScore = 0;
  for (let b = 0; b < 36; b++) {
    const s = hueBins[(b + 35) % 36] + hueBins[b] + hueBins[(b + 1) % 36];
    if (s > bestHueScore) { bestHueScore = s; bestHue = b; }
  }
  let bestLight = -1, bestLightScore = 0;
  for (let b = 0; b < 10; b++) {
    const s = (lightBins[b - 1] || 0) + lightBins[b] + (lightBins[b + 1] || 0);
    if (s > bestLightScore) { bestLightScore = s; bestLight = b; }
  }
  const chromatic = bestHueScore >= bestLightScore;

  // Reference statistics from the pixels inside the winning window.
  const sampleL: number[] = [], sampleA: number[] = [], sampleB: number[] = [], sampleRatio: number[] = [];
  const sampleH: number[] = [];
  k = 0;
  for (let i = 0; i < n; i++) {
    if (bg[i] || alphaAt(i) < 128) continue;
    if (k++ % (step * 4)) continue;
    const C = Math.hypot(A[i], B[i]);
    if (chromatic) {
      if (C < CHROMA_MIN) continue;
      const h = ((Math.atan2(B[i], A[i]) * 180) / Math.PI + 360) % 360;
      if (hueDiff(h, bestHue * 10 + 5) > 15) continue;
      sampleH.push(h);
      sampleRatio.push(C / Math.max(L[i], 5));
    } else {
      if (C >= CHROMA_MIN || Math.abs(Math.floor(L[i] / 10) - bestLight) > 1) continue;
    }
    sampleL.push(L[i]); sampleA.push(A[i]); sampleB.push(B[i]);
  }
  if (sampleL.length < 50) return null;
  const refL = Math.max(median(sampleL), 3);
  const refLab: [number, number, number] = [refL, median(sampleA), median(sampleB)];
  const refRatio = median(sampleRatio);
  // circular mean of hue
  let sx = 0, sy = 0;
  for (const h of sampleH) { sx += Math.cos((h * Math.PI) / 180); sy += Math.sin((h * Math.PI) / 180); }
  const refHue = ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360;

  // Fabric indistinguishable from the background → cannot separate reliably.
  const bgDistance = bgLab && transparentBorder < 0.5 ? deltaE(refLab, bgLab) : Infinity;
  if (bgDistance < 12) return null;

  // --- 3. Fabric membership (shading-invariant) ---
  const weight = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (bg[i] || alphaAt(i) < 128) continue;
    const C = Math.hypot(A[i], B[i]);
    const lr = L[i] / refL;
    let w: number;
    if (chromatic) {
      if (C < 3) continue;
      const h = ((Math.atan2(B[i], A[i]) * 180) / Math.PI + 360) % 360;
      const ratio = C / Math.max(L[i], 5);
      const rr = ratio / Math.max(refRatio, 0.01);
      w = ramp(hueDiff(h, refHue), 14, 26) // same hue family
        * ramp(Math.abs(Math.log(rr)), 0.45, 0.8) // same saturation relative to lightness (excludes black/white/grey graphics)
        * ramp(Math.abs(Math.log(Math.max(lr, 0.01))), 0.9, 1.3); // plausible shading range
    } else {
      // must stay neutral, and only differ from the base by shading (not black stripes on white etc.).
      // Very dark fabrics get an absolute tolerance because their shadows approach L* = 0.
      const shading = Math.max(
        // Accept a wider lightness range so darker/lighter fabric panels and
        // shaded sections of neutral garments are included consistently.
        // Very dark graphics (e.g. black logos) remain outside this range.
        ramp(Math.abs(Math.log(Math.max(lr, 0.01))), 0.65, 0.95),
        ramp(Math.abs(L[i] - refL), 28, 42)
      );
      w = ramp(C, 6, 12) * shading;
    }
    weight[i] = w;
  }

  // --- 4. Remove small isolated "fabric" islands (inside badges, prints, …) ---
  const label = new Int32Array(n).fill(-1);
  const sizes: number[] = [];
  let totalFabric = 0;
  for (let i = 0; i < n; i++) {
    if (weight[i] < 0.5 || label[i] !== -1) continue;
    const id = sizes.length;
    let size = 0;
    sp = 0;
    stack[sp++] = i;
    label[i] = id;
    while (sp > 0) {
      const p = stack[--sp];
      size++;
      const x = p % width;
      const nbs = [x > 0 ? p - 1 : -1, x < width - 1 ? p + 1 : -1, p - width, p + width];
      for (const j of nbs) {
        if (j >= 0 && j < n && label[j] === -1 && weight[j] >= 0.5) {
          label[j] = id;
          stack[sp++] = j;
        }
      }
    }
    sizes.push(size);
    totalFabric += size;
  }
  if (!totalFabric) return null;
  // Keep the main material panels; small same-hue islands are prints/graphics and stay untouched.
  const largest = Math.max(...sizes);
  const minSize = Math.max(30, totalFabric * 0.004, largest * 0.08);
  for (let i = 0; i < n; i++) {
    if (weight[i] <= 0) continue;
    if (label[i] >= 0) {
      if (sizes[label[i]] < minSize) weight[i] = 0;
    } else {
      // soft edge pixel: keep only if adjacent to a kept fabric region
      const x = i % width;
      const nbs = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
      let near = false;
      for (const j of nbs) if (j >= 0 && j < n && label[j] >= 0 && sizes[label[j]] >= minSize) near = true;
      if (!near) weight[i] = 0;
    }
  }

  let fabricSum = 0;
  for (let i = 0; i < n; i++) fabricSum += weight[i];
  // The material must make up a substantial part of the product to be trusted.
  const fabricShare = fabricSum / fgCount;
  if (fabricShare < 0.3) return null;
  // Fabric only slightly different from the background: trust it only if the separation is clean.
  if (bgDistance < 16 && fabricShare < 0.9) return null;

  // Coherence check: real fabric forms solid areas. A frayed/patchy mask means the
  // material could not be separated reliably → show the original instead.
  let solid = 0, edge = 0;
  for (let i = 0; i < n; i++) {
    if (weight[i] < 0.5) continue;
    solid++;
    const x = i % width;
    if (
      x === 0 || x === width - 1 || i < width || i >= n - width ||
      weight[i - 1] < 0.5 || weight[i + 1] < 0.5 || weight[i - width] < 0.5 || weight[i + width] < 0.5
    ) edge++;
  }
  if (!solid || edge / Math.sqrt(solid) > MAX_EDGE_RATIO) return null;

  return { width, height, data, L, weight, refL, refLab };
}

// ---------- recolouring ----------

/** Recolours only the fabric pixels; returns null when the original should be shown. */
export function recolorPixels(an: Analysis, hex: string): Uint8ClampedArray<ArrayBuffer> | null {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const target = rgbToLab(rgb[0], rgb[1], rgb[2]);
  if (deltaE(target, an.refLab) < 4) return null; // already that colour → original
  const [tL, tA, tB] = target;
  const { data, L, weight, refL } = an;
  const downScale = Math.min(2.2, Math.max(0.35, tL / refL));
  const upScale = Math.min(2.2, Math.max(0.15, (100 - tL) / Math.max(100 - refL, 1)));

  const out = new Uint8ClampedArray(data.length);
  out.set(data); // background & protected pixels stay byte-identical
  for (let i = 0; i < weight.length; i++) {
    const w = weight[i];
    if (w <= 0) continue;
    const l = L[i];
    // Transfer shading (wrinkles, seams, shadows, highlights) as a lightness offset from the
    // fabric's base lightness, scaled to the room available in the new colour.
    const d = l - refL;
    const newL = Math.max(0, Math.min(100, tL + d * (d < 0 ? downScale : upScale)));
    const cScale = tL > 1 ? Math.min(1.15, Math.sqrt(Math.max(newL, 0) / tL)) : 1;
    const [r, g, b] = labToRgb(newL, tA * cScale, tB * cScale);
    const o = i * 4;
    out[o] = data[o] + (r - data[o]) * w;
    out[o + 1] = data[o + 1] + (g - data[o + 1]) * w;
    out[o + 2] = data[o + 2] + (b - data[o + 2]) * w;
  }
  return out;
}

function render(an: Analysis, hex: string): Promise<string | null> {
  const out = recolorPixels(an, hex);
  if (!out) return Promise.resolve(null);
  const { width, height } = an;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.putImageData(new ImageData(out, width, height), 0, 0);
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : null), 'image/png');
    } catch {
      resolve(null);
    }
  });
}


/** Apply optional admin masks. Colour mask: white recolours / black protects.
 * Protection mask: white preserves the exact original pixels, black has no effect.
 * The final weight is the colour mask (or automatic segmentation) minus protection.
 */
async function analyseWithMasks(src: string, colorMaskSrc?: string, protectMaskSrc?: string): Promise<Analysis | null> {
  let an: Analysis | null = null;
  try {
    if (colorMaskSrc) {
      const [img, mask] = await Promise.all([loadImage(src), loadImage(colorMaskSrc)]);
      const width = Math.min(MAX_DIMENSION, img.naturalWidth);
      const height = Math.max(1, Math.round(img.naturalHeight * width / img.naturalWidth));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, width, height);
      const data = ctx.getImageData(0, 0, width, height).data;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(mask, 0, 0, width, height);
      const maskData = ctx.getImageData(0, 0, width, height).data;
      const L = new Float32Array(width * height);
      const weight = new Float32Array(width * height);
      const selected: number[] = [];
      for (let i = 0; i < width * height; i++) {
        const lab = rgbToLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
        L[i] = lab[0];
        const brightness = (maskData[i * 4] + maskData[i * 4 + 1] + maskData[i * 4 + 2]) / (3 * 255);
        weight[i] = brightness * (maskData[i * 4 + 3] / 255);
        if (weight[i] > 0.5 && data[i * 4 + 3] >= 128) selected.push(i);
      }
      if (selected.length < 50) return null;
      const refL = Math.max(median(selected.map(i => L[i])), 3);
      const labs = selected.map(i => rgbToLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
      const refLab: [number, number, number] = [refL, median(labs.map(v => v[1])), median(labs.map(v => v[2]))];
      an = { width, height, data, L, weight, refL, refLab };
    } else {
      an = await analyse(src);
    }
    if (!an) return null;

    if (protectMaskSrc) {
      const protect = await loadImage(protectMaskSrc);
      const canvas = document.createElement('canvas');
      canvas.width = an.width; canvas.height = an.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(protect, 0, 0, an.width, an.height);
      const maskData = ctx.getImageData(0, 0, an.width, an.height).data;
      for (let i = 0; i < an.weight.length; i++) {
        const brightness = (maskData[i * 4] + maskData[i * 4 + 1] + maskData[i * 4 + 2]) / (3 * 255);
        const protection = brightness * (maskData[i * 4 + 3] / 255);
        an.weight[i] *= 1 - protection;
      }
    }
    let selectedCount = 0;
    for (let i = 0; i < an.weight.length; i++) if (an.weight[i] > 0.5) selectedCount++;
    return selectedCount >= 50 ? an : null;
  } catch {
    return null;
  }
}

/**
 * Returns an object URL of the product image with only its fabric recoloured to `hex`,
 * or `null` when the original image should be shown instead.
 */
export function recolorFabric(src: string, hex: string, maskSrc?: string, protectMaskSrc?: string): Promise<string | null> {
  const key = `${src}|${maskSrc || 'auto'}|${protectMaskSrc || 'none'}|${hex.toLowerCase()}`;
  let res = resultCache.get(key);
  if (!res) {
    const analysisKey = src + '|' + (maskSrc || 'auto') + '|' + (protectMaskSrc || 'none');
    let an = analysisCache.get(analysisKey);
    if (!an) {
      an = analyseWithMasks(src, maskSrc, protectMaskSrc).catch(() => null);
      analysisCache.set(analysisKey, an);
    }
    res = an.then((a) => {
      if (!a) return null;
      try {
        return render(a, hex).catch(() => null);
      } catch {
        return null;
      }
    });
    resultCache.set(key, res);
  }
  return res;
}
