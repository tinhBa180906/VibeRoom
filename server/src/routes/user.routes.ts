import { Router } from 'express';
import { friendController } from '../controllers/friend.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import { searchUsersQuerySchema } from '../validators/friend.validator';

const router = Router();

router.get('/search', requireAuth, validate({ query: searchUsersQuerySchema }), (req, res) =>
  friendController.searchUsers(req, res),
);

export default router;
