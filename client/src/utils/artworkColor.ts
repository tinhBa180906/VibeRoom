export interface ArtworkAccentTheme {
  accentHex: string;
  accentCss: string;
  accentRgb: string;
  accentSoftCss: string;
}

const MAX_COLOR_CACHE_ENTRIES = 60;
const SAMPLE_SIZE = 24;
const BORDER_SKIP_X = 2;
const BORDER_SKIP_Y = 3; // 3 / 24 = 12.5% -> skips YouTube 4:3 letterbox bars completely
const HUE_BUCKET_COUNT = 20;

const colorCache = new Map<string, ArtworkAccentTheme>();

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function hslToRgbTuple(hDeg: number, sPct: number, lPct: number): [number, number, number] {
  const h = ((hDeg % 360) + 360) % 360;
  const s = clamp(sPct, 0, 100) / 100;
  const l = clamp(lPct, 0, 100) / 100;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return [
    Math.round((r1 + m) * 255),
    Math.round((g1 + m) * 255),
    Math.round((b1 + m) * 255),
  ];
}

function rgbToHsl(r255: number, g255: number, b255: number): [number, number, number] {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) {
    return [0, 0, l];
  }

  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  switch (max) {
    case r:
      h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      break;
    case g:
      h = ((b - r) / d + 2) * 60;
      break;
    default:
      h = ((r - g) / d + 4) * 60;
      break;
  }

  return [h, s, l];
}

function buildThemeFromHsl(hDeg: number, sPct: number, lPct: number): ArtworkAccentTheme {
  const h = Math.round(((hDeg % 360) + 360) % 360);
  const s = Math.round(sPct);
  const l = Math.round(lPct);
  const [r, g, b] = hslToRgbTuple(h, s, l);
  const toHex = (n: number) => n.toString(16).padStart(2, '0');

  return {
    accentHex: `#${toHex(r)}${toHex(g)}${toHex(b)}`,
    accentCss: `hsl(${h}, ${s}%, ${l}%)`,
    accentRgb: `${r}, ${g}, ${b}`,
    accentSoftCss: `hsla(${h}, ${Math.max(20, s - 6)}%, ${Math.max(56, l - 4)}%, 0.32)`,
  };
}

/**
 * Refined moonlight-silver default when idle or before artwork loads.
 */
export const DEFAULT_VIBE_ACCENT: ArtworkAccentTheme = buildThemeFromHsl(215, 36, 82);

/**
 * Moonlight silver accent for monochrome / B&W album covers (`avgSaturation < 0.1`).
 */
export const MONOCHROME_MOONLIGHT_ACCENT: ArtworkAccentTheme = buildThemeFromHsl(215, 22, 82);

const CURATED_FALLBACK_HUES = [208, 342, 34, 168, 262, 18] as const;

export function buildSeedFallbackAccent(seedKey?: string | null): ArtworkAccentTheme {
  if (!seedKey) return DEFAULT_VIBE_ACCENT;
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % CURATED_FALLBACK_HUES.length;
  const hue = CURATED_FALLBACK_HUES[idx];
  return buildThemeFromHsl(hue, 56, 71);
}

export function getCachedArtworkAccent(imageUrl?: string | null): ArtworkAccentTheme | null {
  if (!imageUrl) return null;
  const hit = colorCache.get(imageUrl);
  if (!hit) return null;
  // Refresh LRU position
  colorCache.delete(imageUrl);
  colorCache.set(imageUrl, hit);
  return hit;
}

function setCachedArtworkAccent(imageUrl: string, theme: ArtworkAccentTheme): void {
  if (colorCache.size >= MAX_COLOR_CACHE_ENTRIES) {
    const oldest = colorCache.keys().next().value;
    if (oldest !== undefined) {
      colorCache.delete(oldest);
    }
  }
  colorCache.set(imageUrl, theme);
}

interface HueBucket {
  weight: number;
  cosSum: number;
  sinSum: number;
  satSum: number;
  lightSum: number;
}

function analyzePixelBuffer(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  seedKey?: string,
): ArtworkAccentTheme {
  const buckets: HueBucket[] = Array.from({ length: HUE_BUCKET_COUNT }, () => ({
    weight: 0,
    cosSum: 0,
    sinSum: 0,
    satSum: 0,
    lightSum: 0,
  }));

  let validCount = 0;
  let totalSat = 0;

  for (let y = BORDER_SKIP_Y; y < height - BORDER_SKIP_Y; y++) {
    for (let x = BORDER_SKIP_X; x < width - BORDER_SKIP_X; x++) {
      const offset = (y * width + x) * 4;
      const alpha = data[offset + 3];
      if (alpha < 128) continue;

      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];

      // Perceived relative luminance (ITU-R BT.709)
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (lum < 0.12 || lum > 0.92) continue;

      const [h, s, l] = rgbToHsl(r, g, b);
      validCount++;
      totalSat += s;

      if (s < 0.08) continue;

      // Favor saturated, well-balanced midtones
      const midtoneBalance = Math.max(0.15, 1 - Math.abs(l - 0.52) * 1.35);
      const pixelWeight = (0.32 + s * 0.68) * midtoneBalance;

      const bucketIdx = Math.min(
        HUE_BUCKET_COUNT - 1,
        Math.floor((h / 360) * HUE_BUCKET_COUNT),
      );
      const rad = (h * Math.PI) / 180;
      const bucket = buckets[bucketIdx];
      bucket.weight += pixelWeight;
      bucket.cosSum += Math.cos(rad) * pixelWeight;
      bucket.sinSum += Math.sin(rad) * pixelWeight;
      bucket.satSum += s * pixelWeight;
      bucket.lightSum += l * pixelWeight;
    }
  }

  if (validCount === 0) {
    return buildSeedFallbackAccent(seedKey);
  }

  const avgSaturation = totalSat / validCount;
  if (avgSaturation < 0.1) {
    return MONOCHROME_MOONLIGHT_ACCENT;
  }

  let bestIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < HUE_BUCKET_COUNT; i++) {
    const prev = buckets[(i - 1 + HUE_BUCKET_COUNT) % HUE_BUCKET_COUNT];
    const curr = buckets[i];
    const next = buckets[(i + 1) % HUE_BUCKET_COUNT];
    const neighborhoodScore = curr.weight + (prev.weight + next.weight) * 0.25;

    if (curr.weight > 0 && neighborhoodScore > bestScore) {
      bestScore = neighborhoodScore;
      bestIdx = i;
    }
  }

  if (bestIdx < 0 || buckets[bestIdx].weight <= 0) {
    return MONOCHROME_MOONLIGHT_ACCENT;
  }

  const winner = buckets[bestIdx];
  const meanAngleDeg =
    ((Math.atan2(winner.sinSum, winner.cosSum) * 180) / Math.PI + 360) % 360;
  const meanSatPct = (winner.satSum / winner.weight) * 100;
  const meanLightPct = (winner.lightSum / winner.weight) * 100;

  // Clamp HSL strictly so waveform & highlights stay luminous and soft on dark glass
  const clampedSat = clamp(meanSatPct, 48, 78);
  const clampedLight = clamp(meanLightPct, 64, 76);

  return buildThemeFromHsl(meanAngleDeg, clampedSat, clampedLight);
}

/**
 * Extracts a harmonious dark-mode accent theme from an artwork URL using an isolated
 * CORS-enabled Image + 24x24 offscreen canvas. Never throws or taints visible DOM images.
 */
export async function extractArtworkAccent(
  imageUrl: string | null | undefined,
  seedKey?: string,
): Promise<ArtworkAccentTheme> {
  if (!imageUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return DEFAULT_VIBE_ACCENT;
  }

  const cached = getCachedArtworkAccent(imageUrl);
  if (cached) return cached;

  const fallback = buildSeedFallbackAccent(seedKey ?? imageUrl);

  return new Promise<ArtworkAccentTheme>((resolve) => {
    let settled = false;
    const finish = (theme: ArtworkAccentTheme) => {
      if (settled) return;
      settled = true;
      setCachedArtworkAccent(imageUrl, theme);
      resolve(theme);
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    const timeoutId = window.setTimeout(() => {
      finish(fallback);
    }, 4500);

    img.onload = () => {
      window.clearTimeout(timeoutId);
      try {
        if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
          finish(fallback);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = SAMPLE_SIZE;
        canvas.height = SAMPLE_SIZE;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(fallback);
          return;
        }
        ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        const imageData = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
        const extracted = analyzePixelBuffer(
          imageData.data,
          SAMPLE_SIZE,
          SAMPLE_SIZE,
          seedKey ?? imageUrl,
        );
        finish(extracted);
      } catch {
        // Canvas tainted due to missing CORS headers -> fall back silently
        finish(fallback);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeoutId);
      finish(fallback);
    };

    img.src = imageUrl;
  });
}
