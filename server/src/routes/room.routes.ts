import { Router } from 'express';
import { roomController } from '../controllers/room.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createRoomSchema,
  getRoomQuerySchema,
  listRoomsQuerySchema,
  roomCodeParamsSchema,
  updateRoomSchema,
} from '../validators/room.validator';

const router = Router();

router.get('/', validate({ query: listRoomsQuerySchema }), (req, res) =>
  roomController.listPublicRooms(req, res),
);

router.get('/quick-match', requireAuth, (req, res) => roomController.quickMatch(req, res));

router.post('/', requireAuth, validate({ body: createRoomSchema }), (req, res) =>
  roomController.createRoom(req, res),
);

router.get(
  '/:roomCode',
  requireAuth,
  validate({ params: roomCodeParamsSchema, query: getRoomQuerySchema }),
  (req, res) => roomController.getRoomByCode(req, res),
);

router.patch(
  '/:roomCode',
  requireAuth,
  validate({ params: roomCodeParamsSchema, body: updateRoomSchema }),
  (req, res) => roomController.updateRoom(req, res),
);

export default router;
