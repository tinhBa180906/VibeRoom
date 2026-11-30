import 'dotenv/config';
import { PrismaClient, TrackSourceType } from '@prisma/client';

const prisma = new PrismaClient();

const PRESET_TRACKS: Array<{
  title: string;
  genreTag: string;
  sourceType: TrackSourceType;
  trackUrl: string;
  thumbnailUrl: string;
}> = [
  {
    title: 'Lofi Hip Hop Radio — Beats to Relax/Study to',
    genreTag: 'Lo-fi',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    thumbnailUrl: 'https://img.youtube.com/vi/jfKfPfyJRdk/hqdefault.jpg',
  },
  {
    title: 'Synthwave Radio — Beats to Chill/Game to',
    genreTag: 'Lo-fi',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=4xDzrJKXOOY',
    thumbnailUrl: 'https://img.youtube.com/vi/4xDzrJKXOOY/hqdefault.jpg',
  },
  {
    title: 'Chillhop Radio — Jazzy & Lofi Hip Hop Beats',
    genreTag: 'Chillhop',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=5yx6BWlEVcY',
    thumbnailUrl: 'https://img.youtube.com/vi/5yx6BWlEVcY/hqdefault.jpg',
  },
  {
    title: 'Coffee Shop Radio — 24/7 Lofi & Jazzy Beats',
    genreTag: 'Chillhop',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=lP26UCnoH9s',
    thumbnailUrl: 'https://img.youtube.com/vi/lP26UCnoH9s/hqdefault.jpg',
  },
  {
    title: 'Deep Focus Ambient Music — Study & Coding',
    genreTag: 'Deep Focus',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=oPVte6aMprI',
    thumbnailUrl: 'https://img.youtube.com/vi/oPVte6aMprI/hqdefault.jpg',
  },
  {
    title: 'Dark Ambient Space Music — Pure Concentration',
    genreTag: 'Deep Focus',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=S_MOd40zlYU',
    thumbnailUrl: 'https://img.youtube.com/vi/S_MOd40zlYU/hqdefault.jpg',
  },
  {
    title: 'Acoustic Guitar Relaxing Evening Session',
    genreTag: 'Acoustic',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=2OEL4P1Rz04',
    thumbnailUrl: 'https://img.youtube.com/vi/2OEL4P1Rz04/hqdefault.jpg',
  },
  {
    title: 'Warm Fireplace & Acoustic Guitar Chill',
    genreTag: 'Acoustic',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=1fueZCTYkpA',
    thumbnailUrl: 'https://img.youtube.com/vi/1fueZCTYkpA/hqdefault.jpg',
  },
  {
    title: 'Late Night Indie & Dream Pop Chill Mix',
    genreTag: 'Indie',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=rUxyKA_-grg',
    thumbnailUrl: 'https://img.youtube.com/vi/rUxyKA_-grg/hqdefault.jpg',
  },
  {
    title: 'Midnight Rain & Cozy Piano Instrumentals',
    genreTag: 'Indie',
    sourceType: 'YOUTUBE',
    trackUrl: 'https://www.youtube.com/watch?v=lTRiuFIWV54',
    thumbnailUrl: 'https://img.youtube.com/vi/lTRiuFIWV54/hqdefault.jpg',
  },
];

async function main() {
  // Ensure a system admin user exists for PresetTrack.createdBy FK
  let admin = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
  if (!admin) {
    admin = await prisma.user.upsert({
      where: { email: 'system@viberoom.local' },
      update: {},
      create: {
        email: 'system@viberoom.local',
        username: 'viberoom_system',
        passwordHash: null,
        role: 'ADMIN',
        accountStatus: 'ACTIVE',
        favoriteGenres: ['Lo-fi', 'Chillhop', 'Deep Focus'],
      },
    });
  }

  let createdCount = 0;
  for (const track of PRESET_TRACKS) {
    const existing = await prisma.presetTrack.findFirst({
      where: { trackUrl: track.trackUrl },
    });

    if (existing) {
      await prisma.presetTrack.update({
        where: { id: existing.id },
        data: {
          title: track.title,
          genreTag: track.genreTag,
          thumbnailUrl: track.thumbnailUrl,
          isActive: true,
        },
      });
    } else {
      await prisma.presetTrack.create({
        data: {
          createdBy: admin.id,
          title: track.title,
          genreTag: track.genreTag,
          sourceType: track.sourceType,
          trackUrl: track.trackUrl,
          thumbnailUrl: track.thumbnailUrl,
          isActive: true,
        },
      });
      createdCount++;
    }
  }

  console.log(`Seed completed: ${PRESET_TRACKS.length} preset tracks synced (${createdCount} newly created).`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
