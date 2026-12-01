import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LyricsService,
  normalizeTrackQuery,
  parseLrcLyrics,
} from '../../src/services/lyrics.service';

describe('LyricsService & LRC Utilities', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('normalizes complex YouTube / Anime / Bilingual titles into clean query candidates', () => {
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

  it('handles fetch timeout / network failure safely and returns mode: none', async () => {
    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new DOMException('The operation was aborted', 'TimeoutError')) as unknown as typeof fetch;

    const service = new LyricsService();
    const res = await service.getLyrics({ title: 'Unknown Instrumental Track' });

    expect(res.mode).toBe('none');
    expect(res.lines).toEqual([]);
    expect(res.plainLines).toEqual([]);
  });
});
