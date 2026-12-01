import { beforeEach, describe, expect, it } from 'vitest';
import { sanitizeActivityText } from '../../src/constants/roomSeats';
import { RoomStateStore } from '../../src/sockets/state.store';
import { activityUpdateSchema } from '../../src/sockets/types';

const ROOM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_A = { id: '11111111-1111-4111-8111-111111111111', username: 'alice', avatarUrl: null };
const USER_B = { id: '22222222-2222-4222-8222-222222222222', username: 'bob', avatarUrl: null };

describe('Room Seat & Custom Vibe Activity Presence', () => {
  let store: RoomStateStore;

  beforeEach(() => {
    store = new RoomStateStore();
  });

  it('allows selecting a seat and blocks another user from taking an occupied seat (SEAT_OCCUPIED)', () => {
    const first = store.selectSeat(ROOM_ID, USER_A, 'window-1');
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.presences).toEqual([
        {
          userId: USER_A.id,
          username: 'alice',
          avatarUrl: null,
          seatId: 'window-1',
          activity: null,
          activityIcon: null,
        },
      ]);
    }

    const duplicate = store.selectSeat(ROOM_ID, USER_B, 'window-1');
    expect(duplicate).toEqual({
      ok: false,
      code: 'SEAT_OCCUPIED',
      message: 'Chỗ ngồi này đã có người chọn',
    });
  });

  it('allows switching seats and standing up (seatId: null) while preserving custom activity & icon', () => {
    store.selectSeat(ROOM_ID, USER_A, 'window-1');
    store.setUserActivity(ROOM_ID, USER_A, 'Fix bug xuyên đêm', 'code');

    const switched = store.selectSeat(ROOM_ID, USER_A, 'fireplace-2');
    expect(switched.ok).toBe(true);

    const userBTakesWindow = store.selectSeat(ROOM_ID, USER_B, 'window-1');
    expect(userBTakesWindow.ok).toBe(true);

    const stoodUp = store.selectSeat(ROOM_ID, USER_A, null);
    expect(stoodUp.ok).toBe(true);
    if (stoodUp.ok) {
      const alicePresence = stoodUp.presences.find((p) => p.userId === USER_A.id);
      expect(alicePresence).toEqual({
        userId: USER_A.id,
        username: 'alice',
        avatarUrl: null,
        seatId: null,
        activity: 'Fix bug xuyên đêm',
        activityIcon: 'code',
      });
    }
  });

  it('sanitizes Vietnamese custom text, strips control chars, defaults icon, and clears on whitespace/null', () => {
    expect(sanitizeActivityText('  Ôn   thi\ngiải\u0007 tích  ')).toBe('Ôn thi giải tích');
    expect(sanitizeActivityText('   \n\t\u0000  ')).toBeNull();

    const updated = store.setUserActivity(
      ROOM_ID,
      USER_A,
      '  Nghe   mưa\trơi\u0007 đêm  ',
    );
    expect(updated).toHaveLength(1);
    expect(updated[0]).toEqual({
      userId: USER_A.id,
      username: 'alice',
      avatarUrl: null,
      seatId: null,
      activity: 'Nghe mưa rơi đêm',
      activityIcon: 'sparkles',
    });

    // Clearing via whitespace-only string removes presence when user has no seat
    const clearedBySpaces = store.setUserActivity(ROOM_ID, USER_A, '   \n  ', 'moon');
    expect(clearedBySpaces).toEqual([]);

    // Clearing via null while seated keeps seat and nulls both activity & activityIcon
    store.selectSeat(ROOM_ID, USER_A, 'cafe-2');
    store.setUserActivity(ROOM_ID, USER_A, 'Pha cà phê sữa', 'coffee');
    const clearedSeated = store.setUserActivity(ROOM_ID, USER_A, null);
    expect(clearedSeated).toEqual([
      {
        userId: USER_A.id,
        username: 'alice',
        avatarUrl: null,
        seatId: 'cafe-2',
        activity: null,
        activityIcon: null,
      },
    ]);
  });

  it('enforces max 36 chars and valid icon enum in activityUpdateSchema', () => {
    const valid = activityUpdateSchema.safeParse({
      roomId: ROOM_ID,
      activity: 'Chạy deadline đồ án tốt nghiệp',
      activityIcon: 'flame',
    });
    expect(valid.success).toBe(true);

    const tooLong = activityUpdateSchema.safeParse({
      roomId: ROOM_ID,
      activity: 'a'.repeat(37),
      activityIcon: 'sparkles',
    });
    expect(tooLong.success).toBe(false);
  });

  it('automatically releases seat and presence when user leaves or disconnects', () => {
    store.selectSeat(ROOM_ID, USER_A, 'cafe-1');
    store.setUserActivity(ROOM_ID, USER_A, 'Đọc sách Murakami', 'book');

    const cleanup = store.removeUserPresence(ROOM_ID, USER_A.id);
    expect(cleanup.removed).toBe(true);
    expect(cleanup.presences).toEqual([]);

    const retake = store.selectSeat(ROOM_ID, USER_B, 'cafe-1');
    expect(retake.ok).toBe(true);
  });
});
