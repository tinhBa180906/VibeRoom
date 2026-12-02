import {
  Coffee,
  Flame,
  Headphones,
  Heart,
  LucideIcon,
  Sparkles,
} from 'lucide-react';
import { ReactionType } from '@/services/socket';

export interface MoodReactionMeta {
  type: ReactionType;
  label: string;
  Icon: LucideIcon;
  glowColor: string;
  sparkleColor: string;
}

export const MOOD_REACTIONS: readonly MoodReactionMeta[] = [
  {
    type: 'HEADPHONES',
    label: 'Đang phiêu',
    Icon: Headphones,
    glowColor: 'rgba(148, 210, 255, 0.35)',
    sparkleColor: 'rgba(186, 230, 253, 0.9)',
  },
  {
    type: 'FIRE',
    label: 'Cháy quá',
    Icon: Flame,
    glowColor: 'rgba(251, 169, 76, 0.38)',
    sparkleColor: 'rgba(253, 211, 146, 0.9)',
  },
  {
    type: 'HEART',
    label: 'Chạm cảm xúc',
    Icon: Heart,
    glowColor: 'rgba(244, 152, 184, 0.35)',
    sparkleColor: 'rgba(251, 207, 232, 0.9)',
  },
  {
    type: 'COFFEE',
    label: 'Thư thái',
    Icon: Coffee,
    glowColor: 'rgba(226, 184, 135, 0.35)',
    sparkleColor: 'rgba(245, 222, 195, 0.9)',
  },
  {
    type: 'CLAP',
    label: 'Tuyệt vời',
    Icon: Sparkles,
    glowColor: 'rgba(253, 224, 146, 0.36)',
    sparkleColor: 'rgba(254, 240, 199, 0.92)',
  },
] as const;

const REACTION_LOOKUP: Record<string, MoodReactionMeta> = {
  HEADPHONES: MOOD_REACTIONS[0],
  '🎧': MOOD_REACTIONS[0],
  FIRE: MOOD_REACTIONS[1],
  '🔥': MOOD_REACTIONS[1],
  HEART: MOOD_REACTIONS[2],
  '💜': MOOD_REACTIONS[2],
  '❤️': MOOD_REACTIONS[2],
  COFFEE: MOOD_REACTIONS[3],
  '☕': MOOD_REACTIONS[3],
  CLAP: MOOD_REACTIONS[4],
  '👏': MOOD_REACTIONS[4],
};

const FALLBACK_MOOD_META: MoodReactionMeta = {
  type: 'CLAP',
  label: 'Cảm xúc',
  Icon: Sparkles,
  glowColor: 'rgba(255, 255, 255, 0.28)',
  sparkleColor: 'rgba(255, 255, 255, 0.85)',
};

export function resolveMoodReactionMeta(key?: string | null): MoodReactionMeta {
  if (!key) return FALLBACK_MOOD_META;
  return REACTION_LOOKUP[key] ?? FALLBACK_MOOD_META;
}
