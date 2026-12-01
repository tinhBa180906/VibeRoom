import { Router } from 'express';
import { trackSearchController } from '../controllers/trackSearch.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import { trackSearchQuerySchema } from '../validators/trackSearch.validator';

const router = Router();

router.get('/search', requireAuth, validate({ query: trackSearchQuerySchema }), (req, res) =>
  trackSearchController.search(req, res),
);

export default router;
