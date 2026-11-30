import { Router } from 'express';
import { reportController } from '../controllers/report.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import { createReportSchema } from '../validators/admin.validator';

const router = Router();

router.post('/', requireAuth, validate({ body: createReportSchema }), (req, res) =>
  reportController.create(req, res),
);

export default router;
