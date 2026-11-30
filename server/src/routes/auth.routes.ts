import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { authLimiter } from '../middlewares/rateLimit.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  googleAuthSchema,
  loginSchema,
  registerSchema,
  updateStatusNoteSchema,
} from '../validators/auth.validator';

const router = Router();

router.post('/register', authLimiter, validate({ body: registerSchema }), (req, res) =>
  authController.register(req, res),
);

router.post('/login', authLimiter, validate({ body: loginSchema }), (req, res) =>
  authController.login(req, res),
);

router.post('/google', authLimiter, validate({ body: googleAuthSchema }), (req, res) =>
  authController.googleLogin(req, res),
);

router.get('/me', requireAuth, (req, res) => authController.getMe(req, res));

router.patch(
  '/me/status',
  requireAuth,
  validate({ body: updateStatusNoteSchema }),
  (req, res) => authController.updateStatusNote(req, res),
);

router.post('/logout', (req, res) => authController.logout(req, res));

export default router;
