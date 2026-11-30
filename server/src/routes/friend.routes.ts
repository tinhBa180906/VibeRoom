import { Router } from 'express';
import { friendController } from '../controllers/friend.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import { friendRequestSchema, friendshipIdParamsSchema } from '../validators/friend.validator';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res) => friendController.listFriends(req, res));

router.post('/request', validate({ body: friendRequestSchema }), (req, res) =>
  friendController.sendRequest(req, res),
);

router.patch('/:id/accept', validate({ params: friendshipIdParamsSchema }), (req, res) =>
  friendController.acceptRequest(req, res),
);

router.delete('/:id', validate({ params: friendshipIdParamsSchema }), (req, res) =>
  friendController.removeFriendship(req, res),
);

export default router;
