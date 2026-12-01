import {
  BookOpen,
  Code2,
  Coffee,
  Flame,
  Headphones,
  Moon,
  Music2,
  Sparkles,
} from 'lucide-react';
import { ActivityIcon } from '@/stores/roomStore';

export interface ActivityIconGlyphProps {
  icon?: ActivityIcon | null;
  className?: string;
}

export function ActivityIconGlyph({ icon, className }: ActivityIconGlyphProps) {
  switch (icon) {
    case 'code':
      return <Code2 className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'headphones':
      return <Headphones className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'moon':
      return <Moon className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'music':
      return <Music2 className={className} />;
    case 'sparkles':
    default:
      return <Sparkles className={className} />;
  }
}
