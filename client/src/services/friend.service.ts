import { api } from './api';

export interface FriendRoomPresence {
  roomCode: string;
  title: string;
  genreTag: string;
}

export interface FriendItem {
  friendshipId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  statusNote: string | null;
  currentRoom: FriendRoomPresence | null;
}

export interface FriendRequestItem {
  friendshipId: string;
  userId: string;
  username: string;
  avatarUrl: string | null;
  updatedAt: string;
}

export interface FriendsOverviewResponse {
  friends: FriendItem[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
}

export type RelationStatus =
  | 'NONE'
  | 'ACCEPTED'
  | 'PENDING_SENT'
  | 'PENDING_RECEIVED'
  | 'BLOCKED';

export interface SearchedUser {
  id: string;
  username: string;
  avatarUrl: string | null;
  statusNote: string | null;
  relationStatus: RelationStatus;
  friendshipId: string | null;
}

export const friendService = {
  async searchUsers(q: string): Promise<SearchedUser[]> {
    const res = await api.get<{ success: true; data: { users: SearchedUser[] } }>(
      '/users/search',
      { params: { q } },
    );
    return res.data.data.users;
  },

  async getFriendsOverview(): Promise<FriendsOverviewResponse> {
    const res = await api.get<{ success: true; data: FriendsOverviewResponse }>('/friends');
    return res.data.data;
  },

  async sendRequest(addresseeId: string): Promise<void> {
    await api.post('/friends/request', { addresseeId });
  },

  async acceptRequest(friendshipId: string): Promise<void> {
    await api.patch(`/friends/${encodeURIComponent(friendshipId)}/accept`);
  },

  async removeFriendship(friendshipId: string): Promise<void> {
    await api.delete(`/friends/${encodeURIComponent(friendshipId)}`);
  },
};
