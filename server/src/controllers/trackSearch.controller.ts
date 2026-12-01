import { Request, Response } from 'express';
import { trackSearchService } from '../services/trackSearch.service';
import { TrackSearchQuery } from '../validators/trackSearch.validator';

export class TrackSearchController {
  async search(req: Request, res: Response): Promise<void> {
    const query = req.validated?.query as TrackSearchQuery;
    const result = await trackSearchService.searchTracks({
      q: query.q,
      source: query.source,
      limit: query.limit,
    });

    res.status(200).json({
      success: true,
      data: result,
    });
  }
}

export const trackSearchController = new TrackSearchController();
