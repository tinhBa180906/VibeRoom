import { api } from './api';

export interface LyricLineDto {
  timeSec: number;
  text: string;
}

export interface LyricsCandidateDto {
  id: number;
  mode: 'synced' | 'plain';
  trackName: string;
  artistName: string;
  durationSec: number | null;
  lines: LyricLineDto[];
  plainLines: string[];
}

export interface LyricsDto {
  mode: 'synced' | 'plain' | 'none';
  lines: LyricLineDto[];
  plainLines: string[];
  trackName: string | null;
  artistName: string | null;
  matchedQuery: string | null;
  candidates?: LyricsCandidateDto[];
}

export const lyricsService = {
  async getLyrics(params: {
    title: string;
    artist?: string | null;
    durationSec?: number;
    query?: string;
  }): Promise<LyricsDto> {
    const cleanArtist = params.artist?.trim();
    const roundedDuration =
      params.durationSec && params.durationSec > 0
        ? Math.round(params.durationSec)
        : undefined;

    const res = await api.get<{ success: true; data: { lyrics: LyricsDto } }>('/lyrics', {
      params: {
        title: params.title,
        ...(cleanArtist ? { artist: cleanArtist } : {}),
        ...(roundedDuration
          ? { duration: roundedDuration, durationSec: roundedDuration }
          : {}),
        ...(params.query && params.query.trim().length > 0 ? { query: params.query.trim() } : {}),
      },
    });
    return res.data.data.lyrics;
  },
};
