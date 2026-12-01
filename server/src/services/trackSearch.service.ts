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
const YT_TIMEOUT_MS = 5500;
const MAX_VIDEO_DURATION_SEC = 10800; // 3 hours

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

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
        this.setCached(cacheKey, result);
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
        this.setCached(cacheKey, result);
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

    if (
      result.sourcesStatus.youtube === 'ok' ||
      result.sourcesStatus.soundcloud === 'ok'
    ) {
      this.setCached(cacheKey, result);
    }

    return result;
  }

  async searchYouTube(query: string, limit: number): Promise<UnifiedTrackSearchItem[]> {
    const searchPromise = ytSearch(query);
    const timeoutPromise = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        clearTimeout(timer);
        reject(new Error('YOUTUBE_SEARCH_TIMEOUT'));
      }, YT_TIMEOUT_MS);
    });

    const rawResult = await Promise.race([searchPromise, timeoutPromise]);
    const videos = Array.isArray(rawResult?.videos) ? rawResult.videos : [];

    const items: UnifiedTrackSearchItem[] = [];
    for (const v of videos) {
      if (items.length >= limit) break;
      const videoId = typeof v.videoId === 'string' ? v.videoId.trim() : '';
      const seconds = typeof v.seconds === 'number' ? v.seconds : 0;

      if (!videoId || seconds <= 0 || seconds > MAX_VIDEO_DURATION_SEC) continue;

      const title = typeof v.title === 'string' && v.title.trim() ? v.title.trim() : 'YouTube Track';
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
