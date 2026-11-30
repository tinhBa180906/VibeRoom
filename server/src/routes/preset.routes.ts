import { Router } from 'express';
import { presetController } from '../controllers/preset.controller';
import { validate } from '../middlewares/validate.middleware';
import { listPresetsQuerySchema } from '../validators/friend.validator';

const router = Router();

router.get('/', validate({ query: listPresetsQuerySchema }), (req, res) =>
  presetController.list(req, res),
);

export default router;
