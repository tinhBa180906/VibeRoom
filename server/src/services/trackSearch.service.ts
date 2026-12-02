import ytSearch from 'yt-search';
import { env } from '../config/env';
import { upgradeSoundCloudArtwork } from './trackMetadata.service';

export type TrackSearchSourceParam = 'all' | 'youtube' | 'soundcloud';
export type SourceFetchStatus = 'ok' | 'error' | 'skipped';

export interface UnifiedTrackSearchItem {
  id: string;
  title: string;
  artist: string;
  trackUrl: string;
  source: 'YOUTUBE' | 'SOUNDCLOUD';
  thumbnailUrl: string | null;
  durationSec: number;
}

export interface UnifiedTrackSearchResult {
  items: UnifiedTrackSearchItem[];
  sourcesStatus: {
    youtube: SourceFetchStatus;
    soundcloud: SourceFetchStatus;
  };
}

interface SoundCloudTrackRaw {
  id?: number | string;
  title?: string;
  permalink_url?: string;
  artwork_url?: string | null;
  duration?: number;
  streamable?: boolean;
  policy?: string;
  user?: {
    username?: string;
    avatar_url?: string | null;
  };
}

interface CacheEntry {
  value: UnifiedTrackSearchResult;
  expiresAt: number;
}

const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_SEARCH_CACHE_ENTRIES = 200;
const SC_CLIENT_ID_TTL_MS = 12 * 60 * 60 * 1000;
const YT_INNERTUBE_TIMEOUT_MS = 6000;
const YT_FALLBACK_TIMEOUT_MS = 7000;
const MAX_VIDEO_DURATION_SEC = 10800; // 3 hours

const INNERTUBE_SEARCH_ENDPOINT = 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false';

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function extractYouTubeText(field: unknown): string {
  if (!isRecord(field)) return '';
  if (typeof field.simpleText === 'string' && field.simpleText.trim()) {
    return field.simpleText.trim();
  }
  if (Array.isArray(field.runs)) {
    const joined = field.runs
      .map((run) => (isRecord(run) && typeof run.text === 'string' ? run.text : ''))
      .join('')
      .trim();
    if (joined) return joined;
  }
  return '';
}

/**
 * Parses YouTube duration strings (`MM:SS` or `HH:MM:SS`) into seconds.
 * Returns `0` for livestreams (missing duration) or malformed strings.
 */
export function parseYouTubeDurationSec(raw?: string | null): number {
  if (!raw) return 0;
  const cleaned = raw.trim();
  if (!cleaned) return 0;

  const parts = cleaned.split(':').map((p) => p.trim());
  if (parts.length !== 2 && parts.length !== 3) return 0;
  if (!parts.every((p) => /^\d+$/.test(p))) return 0;

  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isSafeInteger(n) || n < 0)) return 0;

  if (nums.length === 2) {
    return nums[0] * 60 + nums[1];
  }
  return nums[0] * 3600 + nums[1] * 60 + nums[2];
}

function collectInnerTubeVideoRenderers(root: unknown): Array<Record<string, unknown>> {
  const renderers: Array<Record<string, unknown>> = [];
  if (!isRecord(root)) return renderers;

  const contents = isRecord(root.contents) ? root.contents : null;
  const twoCol =
    contents && isRecord(contents.twoColumnSearchResultsRenderer)
      ? contents.twoColumnSearchResultsRenderer
      : null;
  const primary =
    twoCol && isRecord(twoCol.primaryContents) ? twoCol.primaryContents : null;
  const sectionList =
    primary && isRecord(primary.sectionListRenderer) ? primary.sectionListRenderer : null;
  const sections =
    sectionList && Array.isArray(sectionList.contents) ? sectionList.contents : [];

  for (const section of sections) {
    if (!isRecord(section)) continue;
    const itemSection = isRecord(section.itemSectionRenderer)
      ? section.itemSectionRenderer
      : null;
    const items =
      itemSection && Array.isArray(itemSection.contents) ? itemSection.contents : [];

    for (const entry of items) {
      if (!isRecord(entry)) continue;
      if (isRecord(entry.videoRenderer)) {
        renderers.push(entry.videoRenderer);
        continue;
      }
      if (isRecord(entry.richItemRenderer) && isRecord(entry.richItemRenderer.content)) {
        const richContent = entry.richItemRenderer.content;
        if (isRecord(richContent.videoRenderer)) {
          renderers.push(richContent.videoRenderer);
        }
      }
    }
  }

  return renderers;
}

export function interleaveTracks(
  youtubeItems: UnifiedTrackSearchItem[],
  soundcloudItems: UnifiedTrackSearchItem[],
  limit: number,
): UnifiedTrackSearchItem[] {
  const merged: UnifiedTrackSearchItem[] = [];
  const maxLen = Math.max(youtubeItems.length, soundcloudItems.length);

  for (let i = 0; i < maxLen && merged.length < limit; i++) {
    if (i < youtubeItems.length) {
      merged.push(youtubeItems[i]);
      if (merged.length >= limit) break;
    }
    if (i < soundcloudItems.length) {
      merged.push(soundcloudItems[i]);
    }
  }

  return merged;
}

function canCacheSearchResult(
  source: TrackSearchSourceParam,
  status: UnifiedTrackSearchResult['sourcesStatus'],
): boolean {
  if (source === 'youtube') {
    return status.youtube === 'ok';
  }
  if (source === 'soundcloud') {
    return status.soundcloud === 'ok';
  }
  return status.youtube === 'ok' && status.soundcloud === 'ok';
}

export class TrackSearchService {
  private readonly cache = new Map<string, CacheEntry>();
  private cachedScClientId: string | null = null;
  private scClientIdExpiresAt = 0;

  clearCache(): void {
    this.cache.clear();
    this.cachedScClientId = null;
    this.scClientIdExpiresAt = 0;
  }

  private getCached(key: string): UnifiedTrackSearchResult | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  private setCached(key: string, value: UnifiedTrackSearchResult): void {
    if (this.cache.size >= MAX_SEARCH_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    });
  }

  async searchTracks(params: {
    q: string;
    source: TrackSearchSourceParam;
    limit: number;
  }): Promise<UnifiedTrackSearchResult> {
    const normalizedQuery = params.q.replace(/\s{2,}/g, ' ').trim();
    const cacheKey = `${params.source}:${normalizedQuery.toLowerCase()}:${params.limit}`;

    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    if (params.source === 'youtube') {
      try {
        const items = await this.searchYouTube(normalizedQuery, params.limit);
        const result: UnifiedTrackSearchResult = {
          items,
          sourcesStatus: { youtube: 'ok', soundcloud: 'skipped' },
        };
        if (canCacheSearchResult(params.source, result.sourcesStatus)) {
          this.setCached(cacheKey, result);
        }
        return result;
      } catch {
        return {
          items: [],
          sourcesStatus: { youtube: 'error', soundcloud: 'skipped' },
        };
      }
    }

    if (params.source === 'soundcloud') {
      try {
        const items = await this.searchSoundCloud(normalizedQuery, params.limit);
        const result: UnifiedTrackSearchResult = {
          items,
          sourcesStatus: { youtube: 'skipped', soundcloud: 'ok' },
        };
        if (canCacheSearchResult(params.source, result.sourcesStatus)) {
          this.setCached(cacheKey, result);
        }
        return result;
      } catch {
        return {
          items: [],
          sourcesStatus: { youtube: 'skipped', soundcloud: 'error' },
        };
      }
    }

    // source === 'all' -> query YouTube & SoundCloud in parallel
    const perSourceLimit = Math.max(4, Math.ceil(params.limit * 0.75));
    const [ytSettled, scSettled] = await Promise.allSettled([
      this.searchYouTube(normalizedQuery, perSourceLimit),
      this.searchSoundCloud(normalizedQuery, perSourceLimit),
    ]);

    const ytItems = ytSettled.status === 'fulfilled' ? ytSettled.value : [];
    const scItems = scSettled.status === 'fulfilled' ? scSettled.value : [];

    const result: UnifiedTrackSearchResult = {
      items: interleaveTracks(ytItems, scItems, params.limit),
      sourcesStatus: {
        youtube: ytSettled.status === 'fulfilled' ? 'ok' : 'error',
        soundcloud: scSettled.status === 'fulfilled' ? 'ok' : 'error',
      },
    };

    // Never cache degraded/error results so client retries hit upstream immediately
    if (canCacheSearchResult(params.source, result.sourcesStatus)) {
      this.setCached(cacheKey, result);
    }

    return result;
  }

  /**
   * Tier 1 (Primary): Direct YouTube InnerTube JSON search (`POST /youtubei/v1/search`).
   * Avoids HTML scraping (`youtube.com/results`) and `HPE_HEADER_OVERFLOW` Set-Cookie issues.
   */
  async searchYouTubeViaInnerTube(
    query: string,
    limit: number,
  ): Promise<UnifiedTrackSearchItem[]> {
    const res = await fetch(INNERTUBE_SEARCH_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': BROWSER_USER_AGENT,
        'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20241101.00.00',
            hl: 'vi',
            gl: 'VN',
          },
        },
        query,
      }),
      signal: AbortSignal.timeout(YT_INNERTUBE_TIMEOUT_MS),
    });

    if (!res.ok) {
      throw new Error(`YOUTUBE_INNERTUBE_HTTP_${res.status}`);
    }

    const payload: unknown = await res.json();
    const videoRenderers = collectInnerTubeVideoRenderers(payload);

    const items: UnifiedTrackSearchItem[] = [];
    const seenVideoIds = new Set<string>();

    for (const vr of videoRenderers) {
      if (items.length >= limit) break;

      const videoId = typeof vr.videoId === 'string' ? vr.videoId.trim() : '';
      if (!videoId || seenVideoIds.has(videoId)) continue;

      const lengthText = extractYouTubeText(vr.lengthText);
      const durationSec = parseYouTubeDurationSec(lengthText);
      if (!lengthText || durationSec <= 0 || durationSec > MAX_VIDEO_DURATION_SEC) {
        continue;
      }

      seenVideoIds.add(videoId);

      const title = extractYouTubeText(vr.title) || 'YouTube Track';
      const artist =
        extractYouTubeText(vr.ownerText) ||
        extractYouTubeText(vr.longBylineText) ||
        extractYouTubeText(vr.shortBylineText) ||
        'YouTube';

      items.push({
        id: `yt-${videoId}`,
        title: title.slice(0, 200),
        artist: artist.slice(0, 100),
        trackUrl: `https://www.youtube.com/watch?v=${videoId}`,
        source: 'YOUTUBE',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        durationSec,
      });
    }

    return items;
  }

  /**
   * Tier 2 (Fallback): `yt-search` scraper guarded by timeout.
   */
  private async searchYouTubeViaYtSearch(
    query: string,
    limit: number,
  ): Promise<UnifiedTrackSearchItem[]> {
    const searchPromise = ytSearch(query);
    let timer: NodeJS.Timeout | null = null;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('YOUTUBE_SEARCH_TIMEOUT'));
      }, YT_FALLBACK_TIMEOUT_MS);
    });

    let rawResult: Awaited<ReturnType<typeof ytSearch>>;
    try {
      rawResult = await Promise.race([searchPromise, timeoutPromise]);
    } finally {
      if (timer) clearTimeout(timer);
    }

    const videos = Array.isArray(rawResult?.videos) ? rawResult.videos : [];
    const items: UnifiedTrackSearchItem[] = [];
    const seenVideoIds = new Set<string>();

    for (const v of videos) {
      if (items.length >= limit) break;
      const videoId = typeof v.videoId === 'string' ? v.videoId.trim() : '';
      const seconds = typeof v.seconds === 'number' ? v.seconds : 0;

      if (
        !videoId ||
        seenVideoIds.has(videoId) ||
        seconds <= 0 ||
        seconds > MAX_VIDEO_DURATION_SEC
      ) {
        continue;
      }
      seenVideoIds.add(videoId);

      const title =
        typeof v.title === 'string' && v.title.trim() ? v.title.trim() : 'YouTube Track';
      const artist =
        typeof v.author?.name === 'string' && v.author.name.trim()
          ? v.author.name.trim()
          : 'YouTube';

      items.push({
        id: `yt-${videoId}`,
        title: title.slice(0, 200),
        artist: artist.slice(0, 100),
        trackUrl: `https://www.youtube.com/watch?v=${videoId}`,
        source: 'YOUTUBE',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        durationSec: Math.round(seconds),
      });
    }

    return items;
  }

  /**
   * 2-Tier YouTube search: tries InnerTube JSON first; falls back to `yt-search` on failure or 0 items.
   */
  async searchYouTube(query: string, limit: number): Promise<UnifiedTrackSearchItem[]> {
    try {
      const primaryItems = await this.searchYouTubeViaInnerTube(query, limit);
      if (primaryItems.length > 0) {
        return primaryItems;
      }
      console.warn(
        `[TrackSearch] YouTube InnerTube returned 0 items for "${query}", falling back to yt-search`,
      );
    } catch (innerTubeErr) {
      const reason = innerTubeErr instanceof Error ? innerTubeErr.message : String(innerTubeErr);
      console.warn(
        `[TrackSearch] YouTube InnerTube failed, falling back to yt-search: ${reason}`,
      );
    }

    try {
      return await this.searchYouTubeViaYtSearch(query, limit);
    } catch (fallbackErr) {
      const reason = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      console.warn(`[TrackSearch] YouTube fallback yt-search failed: ${reason}`);
      throw fallbackErr;
    }
  }

  async getSoundCloudClientId(): Promise<string> {
    if (env.SOUNDCLOUD_CLIENT_ID && env.SOUNDCLOUD_CLIENT_ID.length >= 16) {
      return env.SOUNDCLOUD_CLIENT_ID;
    }

    if (this.cachedScClientId && Date.now() < this.scClientIdExpiresAt) {
      return this.cachedScClientId;
    }

    const homeRes = await fetch('https://soundcloud.com', {
      headers: { 'User-Agent': BROWSER_USER_AGENT },
      signal: AbortSignal.timeout(4000),
    });

    if (!homeRes.ok) {
      throw new Error(`SOUNDCLOUD_HOME_HTTP_${homeRes.status}`);
    }

    const html = await homeRes.text();
    const assetMatches = html.match(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"'\s>]+\.js/g) ?? [];
    const uniqueAssets = Array.from(new Set(assetMatches));

    // Traverse from the last asset bundles backwards (where client_id resides)
    for (let i = uniqueAssets.length - 1; i >= Math.max(0, uniqueAssets.length - 6); i--) {
      const scriptUrl = uniqueAssets[i];
      try {
        const scriptRes = await fetch(scriptUrl, {
          headers: { 'User-Agent': BROWSER_USER_AGENT },
          signal: AbortSignal.timeout(3500),
        });
        if (!scriptRes.ok) continue;

        const jsText = await scriptRes.text();
        const match =
          /client_id\s*:\s*["']([a-zA-Z0-9]{20,})["']/.exec(jsText) ??
          /client_id=([a-zA-Z0-9]{20,})/.exec(jsText);

        if (match && match[1]) {
          this.cachedScClientId = match[1];
          this.scClientIdExpiresAt = Date.now() + SC_CLIENT_ID_TTL_MS;
          return match[1];
        }
      } catch {
        continue;
      }
    }

    throw new Error('SOUNDCLOUD_CLIENT_ID_NOT_FOUND');
  }

  async searchSoundCloud(query: string, limit: number): Promise<UnifiedTrackSearchItem[]> {
    const clientId = await this.getSoundCloudClientId();
    const fetchLimit = Math.min(30, Math.max(limit * 2, 10));
    const endpoint = `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${encodeURIComponent(clientId)}&limit=${fetchLimit}`;

    const res = await fetch(endpoint, {
      headers: {
        'User-Agent': BROWSER_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(4500),
    });

    if (res.status === 401 || res.status === 403) {
      this.cachedScClientId = null;
      this.scClientIdExpiresAt = 0;
      throw new Error('SOUNDCLOUD_AUTH_EXPIRED');
    }

    if (!res.ok) {
      throw new Error(`SOUNDCLOUD_SEARCH_HTTP_${res.status}`);
    }

    const payload = (await res.json()) as { collection?: unknown };
    const collection = Array.isArray(payload?.collection)
      ? (payload.collection as SoundCloudTrackRaw[])
      : [];

    const items: UnifiedTrackSearchItem[] = [];
    for (let idx = 0; idx < collection.length && items.length < limit; idx++) {
      const track = collection[idx];
      if (!track) continue;
      if (track.streamable === false) continue;
      if (track.policy === 'SNIP' || track.policy === 'BLOCK') continue;
      if (typeof track.duration !== 'number' || track.duration <= 10_000) continue;
      if (typeof track.permalink_url !== 'string' || !track.permalink_url.startsWith('http')) {
        continue;
      }

      const rawThumb = track.artwork_url || track.user?.avatar_url || null;
      const upgradedThumb = upgradeSoundCloudArtwork(rawThumb);
      const title =
        typeof track.title === 'string' && track.title.trim()
          ? track.title.trim()
          : 'SoundCloud Track';
      const artist =
        typeof track.user?.username === 'string' && track.user.username.trim()
          ? track.user.username.trim()
          : 'SoundCloud';

      items.push({
        id: `sc-${track.id ?? idx}`,
        title: title.slice(0, 200),
        artist: artist.slice(0, 100),
        trackUrl: track.permalink_url.trim(),
        source: 'SOUNDCLOUD',
        thumbnailUrl: upgradedThumb,
        durationSec: Math.max(1, Math.round(track.duration / 1000)),
      });
    }

    return items;
  }
}

export const trackSearchService = new TrackSearchService();
