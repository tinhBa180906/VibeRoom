import { Router } from 'express';
import { savedTrackController } from '../controllers/savedTrack.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createSavedTrackSchema,
  savedTrackIdParamsSchema,
} from '../validators/savedTrack.validator';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res) => savedTrackController.list(req, res));

router.post('/', validate({ body: createSavedTrackSchema }), (req, res) =>
  savedTrackController.create(req, res),
);

router.delete('/:id', validate({ params: savedTrackIdParamsSchema }), (req, res) =>
  savedTrackController.remove(req, res),
);

export default router;
