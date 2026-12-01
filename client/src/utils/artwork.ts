export type ArtworkCropPreset = 'auto' | '16:9' | '4:3' | '1:1' | '9:16';

export const ARTWORK_CROP_ORDER: readonly ArtworkCropPreset[] = [
  'auto',
  '16:9',
  '4:3',
  '1:1',
  '9:16',
] as const;

export const ARTWORK_PRESET_LABELS: Record<ArtworkCropPreset, string> = {
  auto: 'Auto',
  '16:9': '16:9',
  '4:3': '4:3',
  '1:1': '1:1',
  '9:16': '9:16',
};

export const PRESET_RATIO_MAP: Record<Exclude<ArtworkCropPreset, 'auto'>, number> = {
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '9:16': 9 / 16,
};

const MIN_ARTWORK_RATIO = 0.5625; // 9:16 vertical
const MAX_ARTWORK_RATIO = 2.35; // 21:9 cinema widescreen
const ARTWORK_PREFS_STORAGE_KEY = 'viberoom:artwork-crop-prefs';
const MAX_STORED_PREFS = 100;

const VALID_PRESET_SET = new Set<string>(ARTWORK_CROP_ORDER);

/**
 * Extracts an 11-character YouTube video ID from watch, short, youtu.be, embed, or ytimg URLs.
 */
export function extractYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const queryId = parsed.searchParams.get('v');
      if (queryId && /^[a-zA-Z0-9_-]{11}$/.test(queryId)) {
        return queryId;
      }

      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === 'shorts' ||
          segments[0] === 'embed' ||
          segments[0] === 'live' ||
          segments[0] === 'v')
      ) {
        const pathId = segments[1];
        return /^[a-zA-Z0-9_-]{11}$/.test(pathId) ? pathId : null;
      }
    }

    if (host.includes('ytimg.com') || host === 'img.youtube.com') {
      const segments = parsed.pathname.split('/').filter(Boolean);
      const viIdx = segments.findIndex((s) => s === 'vi' || s === 'vi_webp');
      const imgId = viIdx >= 0 ? (segments[viIdx + 1] ?? null) : null;
      return imgId && /^[a-zA-Z0-9_-]{11}$/.test(imgId) ? imgId : null;
    }
  } catch {
    // Ignore malformed URLs
  }

  return null;
}

export interface ArtworkCandidates {
  primary: string | null;
  fallback: string | null;
  isYouTube: boolean;
}

/**
 * Resolves primary HD artwork (`maxresdefault.jpg` for YouTube) and safe 4:3 fallback (`hqdefault.jpg`).
 */
export function getArtworkCandidates(
  trackUrl?: string | null,
  thumbnailUrl?: string | null,
  source?: string | null,
): ArtworkCandidates {
  const normalizedThumb = thumbnailUrl?.trim() || null;

  if (source === 'SOUNDCLOUD') {
    return {
      primary: normalizedThumb,
      fallback: null,
      isYouTube: false,
    };
  }

  const videoId = extractYouTubeVideoId(trackUrl) ?? extractYouTubeVideoId(normalizedThumb);
  if (videoId) {
    if (normalizedThumb && normalizedThumb.includes('lh3.googleusercontent.com')) {
      return {
        primary: normalizedThumb,
        fallback: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        isYouTube: true,
      };
    }

    return {
      primary: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`,
      fallback: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      isYouTube: true,
    };
  }

  return {
    primary: normalizedThumb,
    fallback: null,
    isYouTube: false,
  };
}

/**
 * Detects whether a resolved URL points to YouTube's 4:3 letterboxed thumbnail (`hqdefault` / `sddefault`).
 */
export function isYouTubeHqFallbackUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\/(hqdefault|sddefault|mqdefault)\.jpg(\?|$)/i.test(url);
}

/**
 * Clamps aspect ratio safely within `[0.5625 (9:16), 2.35 (21:9)]`.
 */
export function clampArtworkRatio(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) {
    return 16 / 9;
  }
  return Math.min(MAX_ARTWORK_RATIO, Math.max(MIN_ARTWORK_RATIO, ratio));
}

function readPrefsMap(): Record<string, ArtworkCropPreset> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ARTWORK_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    const clean: Record<string, ArtworkCropPreset> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof val === 'string' && VALID_PRESET_SET.has(val)) {
        clean[key] = val as ArtworkCropPreset;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function getSavedArtworkPreset(trackUrl?: string | null): ArtworkCropPreset | null {
  if (!trackUrl) return null;
  const map = readPrefsMap();
  return map[trackUrl] ?? null;
}

export function saveArtworkPreset(trackUrl: string, preset: ArtworkCropPreset): void {
  if (!trackUrl || typeof window === 'undefined') return;
  try {
    const map = readPrefsMap();
    delete map[trackUrl];
    map[trackUrl] = preset;

    const keys = Object.keys(map);
    if (keys.length > MAX_STORED_PREFS) {
      const overflow = keys.length - MAX_STORED_PREFS;
      for (let i = 0; i < overflow; i++) {
        delete map[keys[i]];
      }
    }

    window.localStorage.setItem(ARTWORK_PREFS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or privacy mode restrictions
  }
}

export function getNextArtworkPreset(current: ArtworkCropPreset): ArtworkCropPreset {
  const idx = ARTWORK_CROP_ORDER.indexOf(current);
  if (idx < 0) return 'auto';
  return ARTWORK_CROP_ORDER[(idx + 1) % ARTWORK_CROP_ORDER.length];
}

/**
 * Resolves initial crop preset from saved user preference or smart track heuristics.
 */
export function getInitialArtworkPreset(
  trackUrl?: string | null,
  source?: string | null,
  title?: string | null,
  thumbnailUrl?: string | null,
): ArtworkCropPreset {
  const saved = getSavedArtworkPreset(trackUrl);
  if (saved) return saved;

  const url = trackUrl ?? '';
  if (/\/shorts\//i.test(url)) {
    return '9:16';
  }

  if (source !== 'SOUNDCLOUD') {
    const safeTitle = title ?? '';
    const safeThumb = thumbnailUrl ?? '';
    const isArtTrack =
      safeThumb.includes('lh3.googleusercontent.com') ||
      /\btopic\b/i.test(safeTitle) ||
      /\bofficial audio\b/i.test(safeTitle);
    if (isArtTrack) {
      return '1:1';
    }
  }

  return 'auto';
}

/**
 * Calculates scale factor to eliminate YouTube 4:3 letterbox bars (`hqdefault.jpg`)
 * or subtle 1px border artifacts when cropping.
 */
export function computeArtworkZoom(
  preset: ArtworkCropPreset,
  effectiveRatio: number,
  isUsingHqFallback: boolean,
): number {
  if (isUsingHqFallback) {
    // hqdefault.jpg (480x360) embeds 12.5% top + 12.5% bottom black bars (active picture = 75% height)
    if (effectiveRatio <= 4 / 3 + 0.01) {
      return 1.35;
    }
    if (effectiveRatio > 1.5) {
      return 1.03;
    }
    return 1.22;
  }

  return preset === 'auto' ? 1 : 1.01;
}
