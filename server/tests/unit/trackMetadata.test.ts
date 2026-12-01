import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  detectTrackSource,
  extractYouTubeVideoId,
  trackMetadataService,
  upgradeSoundCloudArtwork,
} from '../../src/services/trackMetadata.service';

describe('TrackMetadataService Unit Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects YouTube and SoundCloud URLs including on.soundcloud.com short links', () => {
    expect(detectTrackSource('https://www.youtube.com/watch?v=jfKfPfyJRdk')).toBe('YOUTUBE');
    expect(detectTrackSource('https://youtu.be/jfKfPfyJRdk')).toBe('YOUTUBE');
    expect(detectTrackSource('https://soundcloud.com/chillhopdotcom/night-walk')).toBe('SOUNDCLOUD');
    expect(detectTrackSource('https://on.soundcloud.com/AbCdEf123')).toBe('SOUNDCLOUD');
    expect(detectTrackSource('https://example.com/audio.mp3')).toBeNull();
  });

  it('extracts YouTube videoId and resolves maxresdefault thumbnail + oEmbed title', async () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=jfKfPfyJRdk')).toBe('jfKfPfyJRdk');
    expect(extractYouTubeVideoId('https://youtu.be/4xDzrJKXOOY?si=123')).toBe('4xDzrJKXOOY');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        title: 'lofi hip hop radio 📚 beats to relax/study to',
        author_name: 'Lofi Girl',
        thumbnail_url: 'https://i.ytimg.com/vi/jfKfPfyJRdk/hqdefault.jpg',
      }),
    } as Response);

    const meta = await trackMetadataService.resolveTrackMetadata(
      'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    );

    expect(meta).toEqual({
      sourceType: 'YOUTUBE',
      canonicalUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
      title: 'lofi hip hop radio 📚 beats to relax/study to',
      authorName: 'Lofi Girl',
      thumbnailUrl: 'https://i.ytimg.com/vi/jfKfPfyJRdk/maxresdefault.jpg',
      durationSec: 180,
    });
  });

  it('resolves SoundCloud short URL redirect and upgrades artwork to -t500x500', async () => {
    expect(
      upgradeSoundCloudArtwork('https://i1.sndcdn.com/artworks-000123456789-abcdef-large.jpg'),
    ).toBe('https://i1.sndcdn.com/artworks-000123456789-abcdef-t500x500.jpg');

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    // 1st call: redirect resolution for on.soundcloud.com
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      url: 'https://soundcloud.com/lofi-artist/midnight-rain?si=xyz',
    } as Response);
    // 2nd call: SoundCloud oEmbed JSON
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        title: 'Midnight Rain by Lofi Artist',
        author_name: 'Lofi Artist',
        thumbnail_url: 'https://i1.sndcdn.com/artworks-zyx987-large.jpg',
      }),
    } as Response);

    const meta = await trackMetadataService.resolveTrackMetadata(
      'https://on.soundcloud.com/short123',
    );

    expect(meta).toEqual({
      sourceType: 'SOUNDCLOUD',
      canonicalUrl: 'https://soundcloud.com/lofi-artist/midnight-rain',
      title: 'Midnight Rain by Lofi Artist',
      authorName: 'Lofi Artist',
      thumbnailUrl: 'https://i1.sndcdn.com/artworks-zyx987-t500x500.jpg',
      durationSec: 180,
    });
  });

  it('gracefully falls back when oEmbed times out or throws network error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('Timeout', 'TimeoutError'));

    const ytFallback = await trackMetadataService.resolveTrackMetadata(
      'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    );
    expect(ytFallback?.title).toBe('YouTube Track');
    expect(ytFallback?.thumbnailUrl).toBe('https://i.ytimg.com/vi/jfKfPfyJRdk/maxresdefault.jpg');

    const scFallback = await trackMetadataService.resolveTrackMetadata(
      'https://soundcloud.com/artist/song',
    );
    expect(scFallback?.title).toBe('SoundCloud Track');
    expect(scFallback?.thumbnailUrl).toBeNull();
  });
});
