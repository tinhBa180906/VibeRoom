import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cleanArtistName,
  LyricsService,
  normalizeTrackQuery,
  parseLrcLyrics,
  parseTrackQuery,
} from '../../src/services/lyrics.service';

describe('LyricsService, Multi-Criteria Scorer & LRC Utilities', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('normalizes complex YouTube / Anime / Vietnamese titles and cleans "- Topic" / "prod. by" / "Official MV"', () => {
    const animeCandidates = normalizeTrackQuery(
      'ヒグチアイ / 悪魔の子 (アニメスペシャルVer.) | Ai Higuchi "Akuma no Ko" Anime Special Ver.',
    );
    expect(animeCandidates.length).toBeGreaterThanOrEqual(2);
    expect(animeCandidates[0]).toBe('Ai Higuchi Akuma no Ko');
    expect(animeCandidates).toContain('ヒグチアイ 悪魔の子');

    const mvCandidates = normalizeTrackQuery(
      'keshi - LIMBO (Official Lyric Video) [4K HD]',
    );
    expect(mvCandidates[0]).toBe('keshi LIMBO');

    expect(cleanArtistName('Hoàng Dũng - Topic')).toBe('Hoàng Dũng');
    expect(cleanArtistName('keshiVEVO')).toBe('keshi');
    expect(cleanArtistName('Sơn Tùng M-TP Official')).toBe('Sơn Tùng M-TP');

    const parsedViet = parseTrackQuery(
      'Hoàng Dũng - Yếu Đuối (Official MV) (ft. Nghệ Sĩ Khách) prod. by ProducerX',
      'Hoàng Dũng - Topic',
    );
    expect(parsedViet.cleanTitle).toBe('Yếu Đuối');
    expect(parsedViet.effectiveArtist).toBe('Hoàng Dũng');
    expect(parsedViet.featuredArtists).toContain('Nghệ Sĩ Khách');
  });

  it('parses [mm:ss.xx] LRC lines accurately and sorts ascending by timeSec', () => {
    const rawLrc = [
      '[ti:Akuma no Ko]',
      '[00:15.50] Tetsu no tama ga seigi no shomei',
      '[00:04.25] Sekai wa zankoku da soredemo kimi wo aisu yo',
      '[00:10.00] ',
      '[01:02.080] Nani wo gisei ni shitemo soredemo kimi wo mamoru yo',
    ].join('\n');

    const parsed = parseLrcLyrics(rawLrc);
    expect(parsed).toEqual([
      { timeSec: 4.25, text: 'Sekai wa zankoku da soredemo kimi wo aisu yo' },
      { timeSec: 15.5, text: 'Tetsu no tama ga seigi no shomei' },
      { timeSec: 62.08, text: 'Nani wo gisei ni shitemo soredemo kimi wo mamoru yo' },
    ]);
  });

  it('prioritizes exact artist + closest duration for "Yếu Đuối" by "Hoàng Dũng - Topic" over wrong singer or sped-up remix', async () => {
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/api/get?')) {
        return { ok: false, status: 404 };
      }

      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            // Wrong singer with identical song title -> must be penalized heavily
            id: 101,
            trackName: 'Yếu Đuối',
            artistName: 'Ca Sĩ Khác Hoàn Toàn',
            duration: 251,
            plainLyrics: 'Lời bài khác trùng tên',
            syncedLyrics: '[00:05.00] Lời bài khác trùng tên',
          },
          {
            // Same artist but sped-up remix (duration off by > 80s) -> must lose to original
            id: 102,
            trackName: 'Yếu Đuối',
            artistName: 'Hoàng Dũng',
            duration: 162,
            plainLyrics: 'Bản sped up',
            syncedLyrics: '[00:03.00] Bản sped up',
          },
          {
            // Correct artist + close duration (even without diacritics in LRCLIB DB!)
            id: 103,
            trackName: 'Yeu Duoi',
            artistName: 'Hoang Dung',
            duration: 250,
            plainLyrics: 'Nếu ngày mai em muốn đi xa',
            syncedLyrics: '[00:14.20] Nếu ngày mai em muốn đi xa\n[00:19.80] Anh sẽ không giữ lại',
          },
        ],
      };
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new LyricsService();
    const res = await service.getLyrics({
      title: 'Yếu Đuối - Hoàng Dũng | Official Music Video [4K]',
      artist: 'Hoàng Dũng - Topic',
      durationSec: 254,
    });

    expect(res.mode).toBe('synced');
    expect(res.artistName).toBe('Hoang Dung');
    expect(res.lines[0]).toEqual({
      timeSec: 14.2,
      text: 'Nếu ngày mai em muốn đi xa',
    });
    expect(res.candidates && res.candidates.length).toBeGreaterThanOrEqual(1);
    expect(res.candidates?.[0]?.id).toBe(103);
  });

  it('prioritizes syncedLyrics with closest duration and caches result in memory', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 1,
          trackName: 'Akuma no Ko (TV Size)',
          artistName: 'Ai Higuchi',
          duration: 90,
          plainLyrics: 'Short plain lyrics',
          syncedLyrics: '[00:02.00] TV size line',
        },
        {
          id: 2,
          trackName: 'Akuma no Ko',
          artistName: 'Ai Higuchi',
          duration: 227,
          plainLyrics: 'Full plain lyrics',
          syncedLyrics: '[00:01.20] Line one\n[00:06.80] Line two',
        },
      ],
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const service = new LyricsService();
    const first = await service.getLyrics({
      title: 'ヒグチアイ / 悪魔の子 (アニメスペシャルVer.) | Ai Higuchi "Akuma no Ko"',
      durationSec: 228,
    });

    expect(first.mode).toBe('synced');
    expect(first.trackName).toBe('Akuma no Ko');
    expect(first.lines).toEqual([
      { timeSec: 1.2, text: 'Line one' },
      { timeSec: 6.8, text: 'Line two' },
    ]);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Second call hits 30-min TTL cache without calling fetch again
    const second = await service.getLyrics({
      title: 'ヒグチアイ / 悪魔の子 (アニメスペシャルVer.) | Ai Higuchi "Akuma no Ko"',
      durationSec: 228,
    });
    expect(second.mode).toBe('synced');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('rejects completely unrelated fuzzy candidates instead of returning a wrong song', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          id: 901,
          trackName: 'Shape of You',
          artistName: 'Ed Sheeran',
          duration: 233,
          syncedLyrics: '[00:05.00] The club isnt the best place',
        },
        {
          id: 902,
          trackName: 'Blinding Lights',
          artistName: 'The Weeknd',
          duration: 200,
          syncedLyrics: '[00:04.00] Ive been tryna call',
        },
      ],
    }) as unknown as typeof fetch;

    const service = new LyricsService();
    const res = await service.getLyrics({
      title: 'Vũ Cát Tường - Vết Mưa (Official MV)',
      artist: 'Vũ Cát Tường',
      durationSec: 230,
    });

    expect(res.mode).toBe('none');
    expect(res.lines).toEqual([]);
    expect(res.candidates).toEqual([]);
  });

  it('falls back to plainLyrics when syncedLyrics is unavailable', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 10,
          trackName: 'Indie Ballad',
          artistName: 'Vibe Artist',
          duration: 200,
          plainLyrics: 'First verse line\nSecond verse line',
          syncedLyrics: null,
        },
      ],
    }) as unknown as typeof fetch;

    const service = new LyricsService();
    const res = await service.getLyrics({ title: 'Vibe Artist - Indie Ballad (Official Audio)' });

    expect(res.mode).toBe('plain');
    expect(res.plainLines).toEqual(['First verse line', 'Second verse line']);
  });

  it('handles fetch timeout / network failure safely without caching transient errors', async () => {
    let failNetwork = true;
    globalThis.fetch = vi.fn(async () => {
      if (failNetwork) {
        throw new DOMException('The operation was aborted', 'TimeoutError');
      }
      return {
        ok: true,
        status: 200,
        json: async () => [
          {
            id: 55,
            trackName: 'Midnight Rain',
            artistName: 'Lofi Artist',
            duration: 180,
            syncedLyrics: '[00:02.00] Soft rain falls',
          },
        ],
      };
    }) as unknown as typeof fetch;

    const service = new LyricsService();
    const first = await service.getLyrics({ title: 'Lofi Artist - Midnight Rain' });
    expect(first.mode).toBe('none');

    // Network recovers -> must NOT serve cached 'none'
    failNetwork = false;
    const second = await service.getLyrics({ title: 'Lofi Artist - Midnight Rain' });
    expect(second.mode).toBe('synced');
    expect(second.trackName).toBe('Midnight Rain');
  });
});
