import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createPresetSchema,
  listAdminUsersQuerySchema,
  listReportsQuerySchema,
  resolveReportSchema,
  updatePresetSchema,
  updateUserStatusSchema,
  uuidIdParamsSchema,
} from '../validators/admin.validator';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/stats', (req, res) => adminController.getStats(req, res));

router.get('/reports', validate({ query: listReportsQuerySchema }), (req, res) =>
  adminController.listReports(req, res),
);

router.patch(
  '/reports/:id',
  validate({ params: uuidIdParamsSchema, body: resolveReportSchema }),
  (req, res) => adminController.resolveReport(req, res),
);

router.get('/users', validate({ query: listAdminUsersQuerySchema }), (req, res) =>
  adminController.listUsers(req, res),
);

router.patch(
  '/users/:id/status',
  validate({ params: uuidIdParamsSchema, body: updateUserStatusSchema }),
  (req, res) => adminController.updateUserStatus(req, res),
);

router.patch('/rooms/:id/close', validate({ params: uuidIdParamsSchema }), (req, res) =>
  adminController.closeRoom(req, res),
);

router.get('/presets', (req, res) => adminController.listPresets(req, res));

router.post('/presets', validate({ body: createPresetSchema }), (req, res) =>
  adminController.createPreset(req, res),
);

router.patch(
  '/presets/:id',
  validate({ params: uuidIdParamsSchema, body: updatePresetSchema }),
  (req, res) => adminController.updatePreset(req, res),
);

router.delete('/presets/:id', validate({ params: uuidIdParamsSchema }), (req, res) =>
  adminController.deletePreset(req, res),
);

export default router;
