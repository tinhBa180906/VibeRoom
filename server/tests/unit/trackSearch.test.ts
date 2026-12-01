import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test';
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test';
process.env.JWT_SECRET = 'test-jwt-secret-key-minimum-32-chars-long';

const mockYtSearch = vi.fn();

vi.mock('yt-search', () => ({
  default: (...args: unknown[]) => mockYtSearch(...args),
}));

describe('TrackSearchService (Unified YouTube & SoundCloud Search)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('normalizes YouTube & SoundCloud results, filters out SNIP 30s previews, upgrades -t500x500 artwork, and interleaves in mode=all', async () => {
    const { TrackSearchService } = await import('../../src/services/trackSearch.service');

    mockYtSearch.mockResolvedValue({
      videos: [
        {
          videoId: 'jfKfPfyJRdk',
          title: 'lofi hip hop radio - live',
          seconds: 0, // livestream -> must be skipped
          author: { name: 'Lofi Girl' },
        },
        {
          videoId: '5qap5aO4i9A',
          title: 'Midnight Study Beats',
          seconds: 215,
          author: { name: 'ChilledCow' },
        },
      ],
    });

    const mockFetch = vi
      .fn()
      // 1. SoundCloud home HTML
      .mockResolvedValueOnce({
        ok: true,
        text: async () =>
          '<html><script src="https://a-v2.sndcdn.com/assets/49-app.js"></script></html>',
      })
      // 2. SoundCloud asset JS containing client_id
      .mockResolvedValueOnce({
        ok: true,
        text: async () => 'window.__sc={client_id:"AbCdEfGhIjKlMnOpQrStUvWxYz123456"}',
      })
      // 3. SoundCloud v2 search response (1 SNIP preview + 1 full track)
      .mockResolvedValueOnce({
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
      });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new TrackSearchService();
    const res = await service.searchTracks({
      q: 'lofi rain',
      source: 'all',
      limit: 6,
    });

    expect(res.sourcesStatus).toEqual({ youtube: 'ok', soundcloud: 'ok' });
    expect(res.items).toHaveLength(2);

    // Interleaved: [YouTube#1, SoundCloud#1]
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

    // Second identical search hits 10-minute LRU/TTL cache without calling upstream again
    const cachedRes = await service.searchTracks({
      q: 'lofi rain',
      source: 'all',
      limit: 6,
    });
    expect(cachedRes.items).toHaveLength(2);
    expect(mockYtSearch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('degrades gracefully when SoundCloud fails or times out, still returning YouTube tracks', async () => {
    const { TrackSearchService } = await import('../../src/services/trackSearch.service');

    mockYtSearch.mockResolvedValue({
      videos: [
        {
          videoId: 'dQw4w9WgXcQ',
          title: 'Acoustic Chill Guitar',
          seconds: 198,
          author: { name: 'Indie Acoustic' },
        },
      ],
    });

    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new DOMException('Timed out', 'TimeoutError')) as unknown as typeof fetch;

    const service = new TrackSearchService();
    const res = await service.searchTracks({
      q: 'acoustic guitar',
      source: 'all',
      limit: 8,
    });

    expect(res.sourcesStatus).toEqual({ youtube: 'ok', soundcloud: 'error' });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].source).toBe('YOUTUBE');
    expect(res.items[0].title).toBe('Acoustic Chill Guitar');
  });
});
