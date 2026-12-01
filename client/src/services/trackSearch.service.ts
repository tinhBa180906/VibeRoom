import { api } from './api';

export type TrackSearchSource = 'all' | 'youtube' | 'soundcloud';

export interface UnifiedTrackSearchItemDto {
  id: string;
  title: string;
  artist: string;
  trackUrl: string;
  source: 'YOUTUBE' | 'SOUNDCLOUD';
  thumbnailUrl: string | null;
  durationSec: number;
}

export interface UnifiedTrackSearchResponse {
  items: UnifiedTrackSearchItemDto[];
  sourcesStatus: {
    youtube: 'ok' | 'error' | 'skipped';
    soundcloud: 'ok' | 'error' | 'skipped';
  };
}

export const trackSearchService = {
  async searchTracks(params: {
    q: string;
    source?: TrackSearchSource;
    limit?: number;
    signal?: AbortSignal;
  }): Promise<UnifiedTrackSearchResponse> {
    const res = await api.get<{ success: true; data: UnifiedTrackSearchResponse }>(
      '/tracks/search',
      {
        params: {
          q: params.q.trim(),
          source: params.source ?? 'all',
          limit: params.limit ?? 8,
        },
        signal: params.signal,
      },
    );
    return res.data.data;
  },
};
