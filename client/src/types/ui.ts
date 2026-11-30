export type RoomGenre = 'Lo-fi' | 'Indie' | 'Chillhop' | 'Acoustic' | 'Deep Focus';

export interface MockUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  status: 'online' | 'listening' | 'offline';
  statusNote?: string;
  currentRoomCode?: string;
  currentRoomTitle?: string;
  currentTrack?: string;
}

export interface MockRoom {
  id: string;
  roomCode: string;
  title: string;
  genreTag: RoomGenre;
  isPrivate: boolean;
  inviteCode?: string;
  hostName: string;
  listenersCount: number;
  maxListeners: number;
  currentTrackTitle: string;
  currentTrackSource: 'YOUTUBE' | 'SOUNDCLOUD' | 'PRESET';
  themeGradient: string;
}

export interface MockQueueItem {
  id: string;
  title: string;
  sourceType: 'YOUTUBE' | 'SOUNDCLOUD' | 'PRESET';
  durationSec: number;
  addedBy: string;
  upvotesCount: number;
  hasUpvoted: boolean;
  status: 'PLAYING' | 'WAITING';
}

export interface MockChatMessage {
  id: string;
  type: 'TEXT' | 'SYSTEM';
  username?: string;
  content: string;
  timestamp: string;
}

export interface AmbientChannel {
  id: 'rain' | 'fire' | 'cafe' | 'waves' | 'wind';
  label: string;
  volume: number;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  leftPct: number;
}
