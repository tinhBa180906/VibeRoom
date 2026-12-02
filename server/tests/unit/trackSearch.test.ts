import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';

const mockYtSearch = vi.fn();

vi.mock('yt-search', () => ({
  default: (...args: unknown[]) => mockYtSearch(...args),
}));

function buildInnerTubePayload(videoRenderers: Array<Record<string, unknown>>) {
  return {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: videoRenderers.map((vr) => ({ videoRenderer: vr })),
                },
              },
            ],
          },
        },
      },
    },
  };
}

describe('TrackSearchService (2-Tier YouTube InnerTube + SoundCloud + Zero-Error Cache)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('uses Tier 1 YouTube InnerTube JSON (MM:SS & HH:MM:SS, filters livestreams), filters SoundCloud SNIP, and caches only when all sources are ok', async () => {
    const { TrackSearchService } = await import('../../src/services/trackSearch.service');

    const innerTubeBody = buildInnerTubePayload([
      {
        // Livestream (no lengthText) -> must be skipped
        videoId: 'jfKfPfyJRdk',
        title: { runs: [{ text: 'lofi hip hop radio - live' }] },
        ownerText: { runs: [{ text: 'Lofi Girl' }] },
      },
      {
        // Standard MM:SS track
        videoId: '5qap5aO4i9A',
        title: { runs: [{ text: 'Midnight Study Beats' }] },
        ownerText: { runs: [{ text: 'ChilledCow' }] },
        lengthText: { simpleText: '3:35' },
      },
      {
        // Long HH:MM:SS mix (within 3 hours) + deduplication check
        videoId: 'mix1HourAbc',
        title: { simpleText: 'Late Night Coding Mix' },
        longBylineText: { runs: [{ text: 'Nightwave Studio' }] },
        lengthText: { simpleText: '1:02:05' },
      },
      {
        // Duplicate videoId -> must be deduplicated
        videoId: '5qap5aO4i9A',
        title: { runs: [{ text: 'Midnight Study Beats Duplicate' }] },
        ownerText: { runs: [{ text: 'ChilledCow' }] },
        lengthText: { simpleText: '3:35' },
      },
      {
        // > 3 hours (10801s) -> must be skipped
        videoId: 'over3Hours1',
        title: { simpleText: '4 Hour Marathon' },
        ownerText: { runs: [{ text: 'Long Stream' }] },
        lengthText: { simpleText: '4:00:00' },
      },
    ]);

    let innerTubeCalls = 0;
    let scSearchCalls = 0;

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('youtubei/v1/search')) {
        innerTubeCalls++;
        return {
          ok: true,
          status: 200,
          json: async () => innerTubeBody,
        };
      }

      if (url === 'https://soundcloud.com') {
        return {
          ok: true,
          status: 200,
          text: async () =>
            '<html><script src="https://a-v2.sndcdn.com/assets/49-app.js"></script></html>',
        };
      }

      if (url.includes('a-v2.sndcdn.com/assets/')) {
        return {
          ok: true,
          status: 200,
          text: async () => 'window.__sc={client_id:"AbCdEfGhIjKlMnOpQrStUvWxYz123456"}',
        };
      }

      if (url.includes('api-v2.soundcloud.com/search/tracks')) {
        scSearchCalls++;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            collection: [
              {
                id: 101,
                title: 'Go+ 30s Preview Track',
                permalink_url: 'https://soundcloud.com/artist/snip-preview',
                artwork_url: 'https://i1.sndcdn.com/artworks-0001-large.jpg',
                duration: 30000,
                streamable: true,
                policy: 'SNIP',
                user: { username: 'Major Label' },
              },
              {
                id: 202,
                title: 'Saigon Rainy Lo-fi',
                permalink_url: 'https://soundcloud.com/indie/saigon-rainy-lofi',
                artwork_url: 'https://i1.sndcdn.com/artworks-0002-large.jpg',
                duration: 184400,
                streamable: true,
                policy: 'ALLOW',
                user: { username: 'Saigon Producer' },
              },
            ],
          }),
        };
      }

      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new TrackSearchService();
    const res = await service.searchTracks({
      q: 'lofi rain',
      source: 'all',
      limit: 6,
    });

    // Tier 1 succeeded -> Tier 2 yt-search was never invoked
    expect(mockYtSearch).not.toHaveBeenCalled();
    expect(res.sourcesStatus).toEqual({ youtube: 'ok', soundcloud: 'ok' });
    expect(res.items).toHaveLength(3);

    // Interleaved: [YouTube#1 (3:35 -> 215s), SoundCloud#1 (184s), YouTube#2 (1:02:05 -> 3725s)]
    expect(res.items[0]).toEqual({
      id: 'yt-5qap5aO4i9A',
      title: 'Midnight Study Beats',
      artist: 'ChilledCow',
      trackUrl: 'https://www.youtube.com/watch?v=5qap5aO4i9A',
      source: 'YOUTUBE',
      thumbnailUrl: 'https://i.ytimg.com/vi/5qap5aO4i9A/hqdefault.jpg',
      durationSec: 215,
    });
    expect(res.items[1]).toEqual({
      id: 'sc-202',
      title: 'Saigon Rainy Lo-fi',
      artist: 'Saigon Producer',
      trackUrl: 'https://soundcloud.com/indie/saigon-rainy-lofi',
      source: 'SOUNDCLOUD',
      thumbnailUrl: 'https://i1.sndcdn.com/artworks-0002-t500x500.jpg',
      durationSec: 184,
    });
    expect(res.items[2]).toEqual({
      id: 'yt-mix1HourAbc',
      title: 'Late Night Coding Mix',
      artist: 'Nightwave Studio',
      trackUrl: 'https://www.youtube.com/watch?v=mix1HourAbc',
      source: 'YOUTUBE',
      thumbnailUrl: 'https://i.ytimg.com/vi/mix1HourAbc/hqdefault.jpg',
      durationSec: 3725,
    });

    // Both sources were 'ok' -> second identical query is served from 10-min cache
    const cachedRes = await service.searchTracks({
      q: 'lofi rain',
      source: 'all',
      limit: 6,
    });
    expect(cachedRes.items).toHaveLength(3);
    expect(innerTubeCalls).toBe(1);
    expect(scSearchCalls).toBe(1);
  });

  it('automatically falls back to Tier 2 yt-search when InnerTube returns HTTP 500 or network error', async () => {
    const { TrackSearchService } = await import('../../src/services/trackSearch.service');

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    }) as unknown as typeof fetch;

    mockYtSearch.mockResolvedValue({
      videos: [
        {
          videoId: 'dQw4w9WgXcQ',
          title: 'Fallback Acoustic Track',
          seconds: 212,
          author: { name: 'Indie Acoustic' },
        },
      ],
    });

    const service = new TrackSearchService();
    const res = await service.searchTracks({
      q: 'acoustic chill',
      source: 'youtube',
      limit: 5,
    });

    expect(mockYtSearch).toHaveBeenCalledTimes(1);
    expect(res.sourcesStatus).toEqual({ youtube: 'ok', soundcloud: 'skipped' });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].title).toBe('Fallback Acoustic Track');
  });

  it('marks youtube="error" when both InnerTube and yt-search fail (e.g. HPE_HEADER_OVERFLOW) and NEVER caches error responses', async () => {
    const { TrackSearchService } = await import('../../src/services/trackSearch.service');

    let shouldFailInnerTube = true;

    globalThis.fetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('youtubei/v1/search')) {
        if (shouldFailInnerTube) {
          throw new Error('ECONNRESET');
        }
        return {
          ok: true,
          status: 200,
          json: async () =>
            buildInnerTubePayload([
              {
                videoId: 'recoveredYt1',
                title: { runs: [{ text: 'Recovered YouTube Song' }] },
                ownerText: { runs: [{ text: 'Recovered Artist' }] },
                lengthText: { simpleText: '4:05' },
              },
            ]),
        };
      }

      if (url === 'https://soundcloud.com') {
        return {
          ok: true,
          status: 200,
          text: async () =>
            '<html><script src="https://a-v2.sndcdn.com/assets/49-app.js"></script></html>',
        };
      }
      if (url.includes('a-v2.sndcdn.com/assets/')) {
        return {
          ok: true,
          status: 200,
          text: async () => 'window.__sc={client_id:"AbCdEfGhIjKlMnOpQrStUvWxYz123456"}',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          collection: [
            {
              id: 777,
              title: 'SoundCloud Partial Result',
              permalink_url: 'https://soundcloud.com/indie/partial',
              artwork_url: null,
              duration: 150000,
              streamable: true,
              policy: 'ALLOW',
              user: { username: 'SC Artist' },
            },
          ],
        }),
      };
    }) as unknown as typeof fetch;

    mockYtSearch.mockRejectedValue(new Error('Parse Error: Header overflow'));

    const service = new TrackSearchService();

    // 1. Degraded mode='all' (YouTube='error', SoundCloud='ok') -> returns SC item but MUST NOT cache
    const degradedAll = await service.searchTracks({
      q: 'son tung',
      source: 'all',
      limit: 6,
    });
    expect(degradedAll.sourcesStatus).toEqual({ youtube: 'error', soundcloud: 'ok' });
    expect(degradedAll.items).toHaveLength(1);
    expect(degradedAll.items[0].source).toBe('SOUNDCLOUD');

    // 2. YouTube-only fails -> youtube='error', MUST NOT cache
    const failedYt = await service.searchTracks({
      q: 'son tung',
      source: 'youtube',
      limit: 6,
    });
    expect(failedYt.sourcesStatus).toEqual({ youtube: 'error', soundcloud: 'skipped' });
    expect(failedYt.items).toHaveLength(0);

    // 3. Now InnerTube recovers -> clicking "Retry" immediately calls upstream and returns fresh YouTube results!
    shouldFailInnerTube = false;

    const retriedAll = await service.searchTracks({
      q: 'son tung',
      source: 'all',
      limit: 6,
    });
    expect(retriedAll.sourcesStatus).toEqual({ youtube: 'ok', soundcloud: 'ok' });
    expect(retriedAll.items.some((i) => i.id === 'yt-recoveredYt1')).toBe(true);

    const retriedYt = await service.searchTracks({
      q: 'son tung',
      source: 'youtube',
      limit: 6,
    });
    expect(retriedYt.sourcesStatus).toEqual({ youtube: 'ok', soundcloud: 'skipped' });
    expect(retriedYt.items[0]?.title).toBe('Recovered YouTube Song');
  });
});
