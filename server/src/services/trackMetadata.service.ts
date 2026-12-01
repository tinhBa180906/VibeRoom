import { QueueSourceType } from '@prisma/client';

export interface ResolvedTrackMetadata {
  sourceType: QueueSourceType;
  canonicalUrl: string;
  title: string;
  authorName: string | null;
  thumbnailUrl: string | null;
  durationSec: number;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'music.youtube.com',
]);

const SOUNDCLOUD_HOSTS = new Set([
  'soundcloud.com',
  'www.soundcloud.com',
  'm.soundcloud.com',
  'on.soundcloud.com',
]);

const OEMBED_TIMEOUT_MS = 4000;

export function detectTrackSource(rawUrl: string): QueueSourceType | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (YOUTUBE_HOSTS.has(host)) return 'YOUTUBE';
    if (SOUNDCLOUD_HOSTS.has(host)) return 'SOUNDCLOUD';
    return null;
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
      return vParam;
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    if (
      segments.length >= 2 &&
      (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live')
    ) {
      const id = segments[1];
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }

    return null;
  } catch {
    return null;
  }
}

export function buildYouTubeMaxResThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;
}

export function upgradeSoundCloudArtwork(thumbnailUrl?: string | null): string | null {
  if (!thumbnailUrl || typeof thumbnailUrl !== 'string') return null;
  return thumbnailUrl.replace(
    /-(large|t300x300|t200x200|badge|small|tiny|mini)\.(jpg|jpeg|png|webp)(\?.*)?$/i,
    '-t500x500.$2$3',
  );
}

async function resolveShortSoundCloudUrl(rawUrl: string): Promise<string> {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.hostname.toLowerCase() !== 'on.soundcloud.com') {
      return rawUrl.trim();
    }

    const res = await fetch(rawUrl.trim(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS),
    });

    if (res.url) {
      const redirected = new URL(res.url);
      if (SOUNDCLOUD_HOSTS.has(redirected.hostname.toLowerCase())) {
        redirected.search = '';
        return redirected.toString();
      }
    }
    return rawUrl.trim();
  } catch {
    return rawUrl.trim();
  }
}

export class TrackMetadataService {
  async resolveTrackMetadata(rawUrl: string): Promise<ResolvedTrackMetadata | null> {
    const sourceType = detectTrackSource(rawUrl);
    if (!sourceType) return null;

    if (sourceType === 'YOUTUBE') {
      return this.resolveYouTube(rawUrl.trim());
    }
    return this.resolveSoundCloud(rawUrl.trim());
  }

  private async resolveYouTube(url: string): Promise<ResolvedTrackMetadata> {
    const videoId = extractYouTubeVideoId(url);
    const highResThumb = videoId ? buildYouTubeMaxResThumbnail(videoId) : null;
    const fallbackTitle = 'YouTube Track';

    try {
      const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
      const res = await fetch(endpoint, {
        signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS),
      });

      if (!res.ok) {
        return {
          sourceType: 'YOUTUBE',
          canonicalUrl: url,
          title: fallbackTitle,
          authorName: null,
          thumbnailUrl: highResThumb,
          durationSec: 180,
        };
      }

      const data = (await res.json()) as {
        title?: unknown;
        author_name?: unknown;
        thumbnail_url?: unknown;
      };

      const rawTitle =
        typeof data.title === 'string' && data.title.trim().length > 0
          ? data.title.trim()
          : fallbackTitle;
      const authorName =
        typeof data.author_name === 'string' && data.author_name.trim().length > 0
          ? data.author_name.trim()
          : null;
      const oembedThumb =
        typeof data.thumbnail_url === 'string' && data.thumbnail_url.trim().length > 0
          ? data.thumbnail_url.trim()
          : null;

      return {
        sourceType: 'YOUTUBE',
        canonicalUrl: url,
        title: rawTitle.slice(0, 200),
        authorName,
        thumbnailUrl: highResThumb ?? oembedThumb,
        durationSec: 180,
      };
    } catch {
      return {
        sourceType: 'YOUTUBE',
        canonicalUrl: url,
        title: fallbackTitle,
        authorName: null,
        thumbnailUrl: highResThumb,
        durationSec: 180,
      };
    }
  }

  private async resolveSoundCloud(url: string): Promise<ResolvedTrackMetadata> {
    const fallbackTitle = 'SoundCloud Track';
    const canonicalUrl = await resolveShortSoundCloudUrl(url);

    try {
      const endpoint = `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(canonicalUrl)}`;
      const res = await fetch(endpoint, {
        signal: AbortSignal.timeout(OEMBED_TIMEOUT_MS),
      });

      if (!res.ok) {
        return {
          sourceType: 'SOUNDCLOUD',
          canonicalUrl,
          title: fallbackTitle,
          authorName: null,
          thumbnailUrl: null,
          durationSec: 180,
        };
      }

      const data = (await res.json()) as {
        title?: unknown;
        author_name?: unknown;
        thumbnail_url?: unknown;
      };

      const rawTitle =
        typeof data.title === 'string' && data.title.trim().length > 0
          ? data.title.trim()
          : fallbackTitle;
      const authorName =
        typeof data.author_name === 'string' && data.author_name.trim().length > 0
          ? data.author_name.trim()
          : null;
      const rawThumb =
        typeof data.thumbnail_url === 'string' && data.thumbnail_url.trim().length > 0
          ? data.thumbnail_url.trim()
          : null;

      return {
        sourceType: 'SOUNDCLOUD',
        canonicalUrl,
        title: rawTitle.slice(0, 200),
        authorName,
        thumbnailUrl: upgradeSoundCloudArtwork(rawThumb),
        durationSec: 180,
      };
    } catch {
      return {
        sourceType: 'SOUNDCLOUD',
        canonicalUrl,
        title: fallbackTitle,
        authorName: null,
        thumbnailUrl: null,
        durationSec: 180,
      };
    }
  }
}

export const trackMetadataService = new TrackMetadataService();
