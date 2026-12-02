import { Request, Response } from 'express';
import { lyricsService } from '../services/lyrics.service';
import { GetLyricsQuery } from '../validators/lyrics.validator';

export class LyricsController {
  async getLyrics(req: Request, res: Response): Promise<void> {
    const query = req.validated?.query as GetLyricsQuery;
    const resolvedTitle = (query.title || query.q || '').trim();
    const resolvedDuration = query.duration ?? query.durationSec;

    const lyrics = await lyricsService.getLyrics({
      title: resolvedTitle,
      artist: query.artist,
      durationSec: resolvedDuration,
      customQuery: query.query,
    });

    res.status(200).json({
      success: true,
      data: { lyrics },
    });
  }
}

export const lyricsController = new LyricsController();
