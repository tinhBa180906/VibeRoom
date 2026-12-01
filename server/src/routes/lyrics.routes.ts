import { Router } from 'express';
import { lyricsController } from '../controllers/lyrics.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import { getLyricsQuerySchema } from '../validators/lyrics.validator';

const router = Router();

router.get('/', requireAuth, validate({ query: getLyricsQuerySchema }), (req, res) =>
  lyricsController.getLyrics(req, res),
);

export default router;
