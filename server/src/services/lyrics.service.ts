export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsLookupResult {
  mode: 'synced' | 'plain' | 'none';
  lines: LyricLine[];
  plainLines: string[];
  trackName: string | null;
  artistName: string | null;
  matchedQuery: string | null;
}

interface LrclibSearchItem {
  id?: number;
  name?: string;
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

interface CacheEntry {
  value: LyricsLookupResult;
  expiresAt: number;
}

const LRCLIB_SEARCH_URL = 'https://lrclib.net/api/search';
const LRCLIB_TIMEOUT_MS = 4500;
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;

const BRACKET_NOISE_REGEX =
  /(\([^)]*\)|\[[^\]]*\]|【[^】]*】|（[^）]*）)/gi;

const BRACKET_NOISE_KEYWORDS =
  /(official|music\s*video|lyric|lyrics|audio|visualizer|mv|m\/v|hd|4k|hq|live|karaoke|vietsub|engsub|sub|ver\.?|version|special|アニメ|スペシャル|ost|soundtrack|full|pv|teaser|trailer)/i;

const INLINE_NOISE_REGEX =
  /\b(?:official\s+music\s+video|official\s+lyric(?:s)?(?:\s+video)?|official\s+video|official\s+audio|official\s+mv|music\s+video|lyric(?:s)?\s+video|anime\s+special\s+ver\.?|special\s+ver\.?|full\s+ver\.?|short\s+ver\.?|tv\s+size|m\/v|mv|4k\s*hd|4k|1080p|hd)(?=\s|$|[.,!?;:])/gi;

function cleanSegment(raw: string): string {
  const withoutNoiseBrackets = raw.replace(BRACKET_NOISE_REGEX, (match) => {
    return BRACKET_NOISE_KEYWORDS.test(match) ? ' ' : match;
  });

  return withoutNoiseBrackets
    .replace(/[「」『』"“”]/g, ' ')
    .replace(INLINE_NOISE_REGEX, ' ')
    .replace(/\b(?:ft|feat)\.?\s+/gi, ' ')
    .replace(/[_~]+/g, ' ')
    .replace(/\s*[/／]\s*/g, ' ')
    .replace(/\s+[-–—]\s+/g, ' ')
    .replace(/\s+[.,;:!?-]+(?=\s|$)/g, ' ')
    .replace(/^[.,;:!?-\s]+|[.,;:!?-\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function hasLatinLetters(text: string): boolean {
  return /[A-Za-z]/.test(text);
}

/**
 * Normalizes messy YouTube / SoundCloud / Anime track titles into 1–3 prioritized search queries.
 */
export function normalizeTrackQuery(rawTitle: string): string[] {
  if (!rawTitle || typeof rawTitle !== 'string') return [];

  const pipeParts = rawTitle
    .split(/[|｜]/)
    .map((part) => cleanSegment(part))
    .filter((part) => part.length >= 2);

  const candidates: string[] = [];
  const pushUnique = (q: string) => {
    const normalized = q.replace(/\s{2,}/g, ' ').trim();
    if (normalized.length < 2) return;
    const exists = candidates.some((item) => item.toLowerCase() === normalized.toLowerCase());
    if (!exists && candidates.length < 3) {
      candidates.push(normalized);
    }
  };

  if (pipeParts.length >= 2) {
    // Detect bilingual titles like: `ヒグチアイ / 悪魔の子 | Ai Higuchi "Akuma no Ko"`
    const rawPipeSegments = rawTitle.split(/[|｜]/).map((s) => s.trim());
    const looksLikeParallelTranslations = rawPipeSegments.some(
      (s) => /[/／「」"“”]/.test(s) && s.length >= 6,
    );

    if (looksLikeParallelTranslations) {
      const latinFirst = [...pipeParts].sort(
        (a, b) => Number(hasLatinLetters(b)) - Number(hasLatinLetters(a)),
      );
      for (const part of latinFirst) {
        pushUnique(part);
      }
    } else {
      // Artist | Song Title pattern (e.g. `Sơn Tùng M-TP | CHÚNG TA CỦA TƯƠNG LAI`)
      pushUnique(pipeParts.slice(0, 2).join(' '));
      for (const part of pipeParts) {
        pushUnique(part);
      }
    }
  } else {
    const cleanedFull = cleanSegment(rawTitle);
    pushUnique(cleanedFull);

    // Also split `Artist - Track` or `Artist / Track` to provide a concise fallback
    const dashOrSlashParts = rawTitle
      .split(/\s+(?:[-–—]|[/／])\s+/)
      .map((p) => cleanSegment(p))
      .filter((p) => p.length >= 2);

    if (dashOrSlashParts.length >= 2) {
      pushUnique(`${dashOrSlashParts[0]} ${dashOrSlashParts[1]}`);
      pushUnique(dashOrSlashParts[dashOrSlashParts.length - 1]);
    }
  }

  return candidates.slice(0, 3);
}

/**
 * Parses LRC formatted synced lyrics (`[mm:ss.xx] text`) into ascending time-sorted lines.
 */
export function parseLrcLyrics(lrcText: string): LyricLine[] {
  if (!lrcText || typeof lrcText !== 'string') return [];

  const lines: LyricLine[] = [];
  const rawRows = lrcText.split(/\r?\n/);
  const timeTagGlobal = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const row of rawRows) {
    const matches = [...row.matchAll(timeTagGlobal)];
    if (matches.length === 0) continue;

    const lyricText = row.replace(timeTagGlobal, '').trim();
    if (!lyricText) continue;

    for (const match of matches) {
      const minutes = Number.parseInt(match[1], 10);
      const seconds = Number.parseInt(match[2], 10);
      const fractionRaw = match[3];
      let fractionSec = 0;

      if (fractionRaw) {
        const divisor = Math.pow(10, fractionRaw.length);
        fractionSec = Number.parseInt(fractionRaw, 10) / divisor;
      }

      const totalSec = Number((minutes * 60 + seconds + fractionSec).toFixed(3));
      if (Number.isFinite(totalSec) && totalSec >= 0) {
        lines.push({ timeSec: totalSec, text: lyricText });
      }
    }
  }

  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

export function parsePlainLyrics(plainText: string): string[] {
  if (!plainText || typeof plainText !== 'string') return [];
  return plainText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function scoreCandidateItem(item: LrclibSearchItem, targetDurationSec?: number): number {
  if (item.instrumental) return -500;

  let score = 0;
  const hasSynced =
    typeof item.syncedLyrics === 'string' && parseLrcLyrics(item.syncedLyrics).length > 0;
  const hasPlain =
    typeof item.plainLyrics === 'string' && parsePlainLyrics(item.plainLyrics).length > 0;

  if (hasSynced) score += 1000;
  else if (hasPlain) score += 200;
  else return -1000;

  if (
    targetDurationSec &&
    targetDurationSec > 0 &&
    typeof item.duration === 'number' &&
    Number.isFinite(item.duration)
  ) {
    const diff = Math.abs(item.duration - targetDurationSec);
    score -= Math.min(180, diff * 2);
  }

  return score;
}

export class LyricsService {
  private readonly cache = new Map<string, CacheEntry>();

  clearCache(): void {
    this.cache.clear();
  }

  private getCached(key: string): LyricsLookupResult | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    // Refresh LRU order
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  private setCached(key: string, value: LyricsLookupResult): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  async getLyrics(params: {
    title: string;
    durationSec?: number;
    customQuery?: string;
  }): Promise<LyricsLookupResult> {
    const manualQuery = params.customQuery?.trim();
    const candidates = manualQuery
      ? [cleanSegment(manualQuery) || manualQuery]
      : normalizeTrackQuery(params.title);

    if (candidates.length === 0) {
      return {
        mode: 'none',
        lines: [],
        plainLines: [],
        trackName: null,
        artistName: null,
        matchedQuery: null,
      };
    }

    const durationBucket =
      params.durationSec && params.durationSec > 0
        ? Math.round(params.durationSec / 5) * 5
        : 0;
    const cacheKey = `${candidates.join('||').toLowerCase()}::${durationBucket}`;

    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    let bestPlainFallback: LyricsLookupResult | null = null;
    let hadSuccessfulHttpResponse = false;

    for (const query of candidates) {
      const fetchOutcome = await this.queryLrclib(query);
      if (!fetchOutcome.ok) {
        continue;
      }
      hadSuccessfulHttpResponse = true;

      const items = fetchOutcome.items;
      if (items.length === 0) continue;

      const ranked = [...items]
        .map((item) => ({
          item,
          score: scoreCandidateItem(item, params.durationSec),
        }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score);

      if (ranked.length === 0) continue;

      const top = ranked[0].item;
      const trackName = (top.trackName ?? top.name ?? null) || null;
      const artistName = top.artistName ?? null;

      if (typeof top.syncedLyrics === 'string') {
        const syncedLines = parseLrcLyrics(top.syncedLyrics);
        if (syncedLines.length > 0) {
          const result: LyricsLookupResult = {
            mode: 'synced',
            lines: syncedLines,
            plainLines: syncedLines.map((l) => l.text),
            trackName,
            artistName,
            matchedQuery: query,
          };
          this.setCached(cacheKey, result);
          return result;
        }
      }

      if (!bestPlainFallback && typeof top.plainLyrics === 'string') {
        const plainLines = parsePlainLyrics(top.plainLyrics);
        if (plainLines.length > 0) {
          bestPlainFallback = {
            mode: 'plain',
            lines: plainLines.map((text) => ({ timeSec: 0, text })),
            plainLines,
            trackName,
            artistName,
            matchedQuery: query,
          };
        }
      }
    }

    if (bestPlainFallback) {
      this.setCached(cacheKey, bestPlainFallback);
      return bestPlainFallback;
    }

    const noneResult: LyricsLookupResult = {
      mode: 'none',
      lines: [],
      plainLines: [],
      trackName: null,
      artistName: null,
      matchedQuery: null,
    };

    if (hadSuccessfulHttpResponse) {
      this.setCached(cacheKey, noneResult);
    }

    return noneResult;
  }

  private async queryLrclib(
    query: string,
  ): Promise<{ ok: true; items: LrclibSearchItem[] } | { ok: false }> {
    try {
      const url = `${LRCLIB_SEARCH_URL}?q=${encodeURIComponent(query)}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'VibeRoom/1.0',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(LRCLIB_TIMEOUT_MS),
      });

      if (!res.ok) return { ok: false };
      const data: unknown = await res.json();
      if (!Array.isArray(data)) return { ok: false };
      return { ok: true, items: data as LrclibSearchItem[] };
    } catch {
      return { ok: false };
    }
  }
}

export const lyricsService = new LyricsService();
