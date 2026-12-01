import { beforeEach, describe, expect, it } from 'vitest';
import { RoomStateStore } from '../../src/sockets/state.store';

const ROOM_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_A = { id: '11111111-1111-4111-8111-111111111111', username: 'alice', avatarUrl: null };
const USER_B = { id: '22222222-2222-4222-8222-222222222222', username: 'bob', avatarUrl: null };

describe('Room Seat & Activity Presence (RoomStateStore)', () => {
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

  it('allows switching seats and standing up (seatId: null), freeing the previous seat', () => {
    store.selectSeat(ROOM_ID, USER_A, 'window-1');
    store.setUserActivity(ROOM_ID, USER_A, 'CODING');

    // User A switches to fireplace-2; window-1 becomes available for User B
    const switched = store.selectSeat(ROOM_ID, USER_A, 'fireplace-2');
    expect(switched.ok).toBe(true);

    const userBTakesWindow = store.selectSeat(ROOM_ID, USER_B, 'window-1');
    expect(userBTakesWindow.ok).toBe(true);

    // User A stands up (seatId = null) while keeping activity = CODING
    const stoodUp = store.selectSeat(ROOM_ID, USER_A, null);
    expect(stoodUp.ok).toBe(true);
    if (stoodUp.ok) {
      const alicePresence = stoodUp.presences.find((p) => p.userId === USER_A.id);
      expect(alicePresence).toEqual({
        userId: USER_A.id,
        username: 'alice',
        avatarUrl: null,
        seatId: null,
        activity: 'CODING',
      });
    }
  });

  it('updates activity status and cleans up entry when both seatId and activity become null', () => {
    const updated = store.setUserActivity(ROOM_ID, USER_A, 'STUDYING');
    expect(updated).toHaveLength(1);
    expect(updated[0].activity).toBe('STUDYING');
    expect(updated[0].seatId).toBeNull();

    const cleared = store.setUserActivity(ROOM_ID, USER_A, null);
    expect(cleared).toEqual([]);
  });

  it('automatically releases seat and presence when user leaves or disconnects', () => {
    store.selectSeat(ROOM_ID, USER_A, 'cafe-1');
    store.setUserActivity(ROOM_ID, USER_A, 'CHILLING');

    const cleanup = store.removeUserPresence(ROOM_ID, USER_A.id);
    expect(cleanup.removed).toBe(true);
    expect(cleanup.presences).toEqual([]);

    // User B can immediately sit at cafe-1
    const retake = store.selectSeat(ROOM_ID, USER_B, 'cafe-1');
    expect(retake.ok).toBe(true);
  });
});
