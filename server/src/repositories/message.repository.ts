import { MessageType, Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

const MESSAGE_INCLUDE = {
  user: {
    select: {
      id: true,
      username: true,
      avatarUrl: true,
    },
  },
} as const;

export type MessageWithSender = Prisma.MessageGetPayload<{
  include: typeof MESSAGE_INCLUDE;
}>;

export class MessageRepository {
  async createMessage(data: {
    roomId: string;
    userId?: string | null;
    messageType: MessageType;
    content: string;
  }): Promise<MessageWithSender> {
    return prisma.message.create({
      data: {
        roomId: data.roomId,
        userId: data.userId ?? null,
        messageType: data.messageType,
        content: data.content,
      },
      include: MESSAGE_INCLUDE,
    });
  }

  async listRecentByRoom(roomId: string, limit = 50): Promise<MessageWithSender[]> {
    const items = await prisma.message.findMany({
      where: { roomId },
      include: MESSAGE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return items.reverse();
  }
}

export const messageRepository = new MessageRepository();
