import { api } from './api';

export interface LyricLineDto {
  timeSec: number;
  text: string;
}

export interface LyricsDto {
  mode: 'synced' | 'plain' | 'none';
  lines: LyricLineDto[];
  plainLines: string[];
  trackName: string | null;
  artistName: string | null;
  matchedQuery: string | null;
}

export const lyricsService = {
  async getLyrics(params: {
    title: string;
    durationSec?: number;
    query?: string;
  }): Promise<LyricsDto> {
    const res = await api.get<{ success: true; data: { lyrics: LyricsDto } }>('/lyrics', {
      params: {
        title: params.title,
        ...(params.durationSec && params.durationSec > 0
          ? { durationSec: Math.round(params.durationSec) }
          : {}),
        ...(params.query && params.query.trim().length > 0 ? { query: params.query.trim() } : {}),
      },
    });
    return res.data.data.lyrics;
  },
};
