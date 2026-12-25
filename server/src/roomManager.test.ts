import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomManager } from './roomManager.js';
import {
  SlidingWindowRateLimiter,
  validateChatPayload,
  validateGameAction,
  validatePlayerIdentity,
  validateRoomCode,
  validateRulesPatch,
} from './validation.js';

describe('RoomManager reconnect grace & lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps disconnected player during grace period and allows reconnect', () => {
    vi.useFakeTimers();
    const mgr = new RoomManager({ reconnectGraceMs: 10_000 });
    const room = mgr.createRoom({ id: 'p1', name: 'Alice', avatar: 'fox', socketId: 's1' });
    mgr.joinRoom(room.code, { id: 'p2', name: 'Bob', avatar: 'owl', socketId: 's2' });
    mgr.startGame(room.code, 'p1');

    // Bob disconnects transiently
    const disc = mgr.handleDisconnect('s2');
    expect(disc?.room?.seats).toHaveLength(2);
    expect(disc?.room?.seats.find((s) => s.id === 'p2')?.connected).toBe(false);
    expect(disc?.room?.game?.players.find((p) => p.id === 'p2')?.connected).toBe(false);

    // Bob reconnects before grace period expires
    vi.advanceTimersByTime(5_000);
    const rejoin = mgr.joinRoom(room.code, { id: 'p2', name: 'Bob', avatar: 'owl', socketId: 's2_new' });
    expect(rejoin.room?.seats.find((s) => s.id === 'p2')?.connected).toBe(true);
    expect(rejoin.room?.seats.find((s) => s.id === 'p2')?.socketId).toBe('s2_new');

    // Advancing past original grace does NOT remove Bob
    vi.advanceTimersByTime(10_000);
    expect(mgr.getRoom(room.code)?.seats).toHaveLength(2);
    mgr.clearAllTimers();
  });

  it('removes disconnected player, returns cards to drawPile, and transfers host on grace expiry', () => {
    vi.useFakeTimers();
    const mgr = new RoomManager({ reconnectGraceMs: 5_000 });
    const room = mgr.createRoom({ id: 'p1', name: 'Alice', avatar: 'fox', socketId: 's1' });
    mgr.joinRoom(room.code, { id: 'p2', name: 'Bob', avatar: 'owl', socketId: 's2' });
    mgr.joinRoom(room.code, { id: 'p3', name: 'Cara', avatar: 'cat', socketId: 's3' });
    mgr.startGame(room.code, 'p1');

    const initialDrawCount = room.game!.drawPile.length;
    const p1Cards = room.game!.players[0].hand.length;

    let expiredCalled = false;
    mgr.handleDisconnect('s1', (updated) => {
      expiredCalled = true;
      expect(updated?.hostId).toBe('p2');
      expect(updated?.seats.map((s) => s.id)).toEqual(['p2', 'p3']);
      expect(updated?.game?.drawPile.length).toBe(initialDrawCount + p1Cards);
    });

    vi.advanceTimersByTime(5_000);
    expect(expiredCalled).toBe(true);
    mgr.clearAllTimers();
  });

  it('enforces host-only operations and expires abandoned rooms', () => {
    const mgr = new RoomManager({ roomIdleTtlMs: 60_000 });
    const room = mgr.createRoom({ id: 'p1', name: 'Alice', avatar: 'fox', socketId: 's1' });
    mgr.joinRoom(room.code, { id: 'p2', name: 'Bob', avatar: 'owl', socketId: 's2' });

    // Non-host cannot add bot, update rules, or start game
    expect(mgr.addBot(room.code, 'p2', 'smart')).toBeNull();
    expect(mgr.updateRules(room.code, 'p2', { allowStacking: true })).toBeNull();
    expect(mgr.startGame(room.code, 'p2').error).toBe('Only the host can start.');

    // Expire room when idle beyond TTL
    const expired = mgr.expireAbandonedRooms(room.lastActivityAt + 61_000);
    expect(expired).toEqual([room.code]);
    expect(mgr.getRoom(room.code)).toBeUndefined();
  });
});

describe('Server payload validation & rate limiter', () => {
  it('validates room codes, identities, rules, chat, and game actions', () => {
    expect(validateRoomCode(' ab12cd ')).toBe('AB12CD');
    expect(validateRoomCode('bad!')).toBeNull();

    expect(validatePlayerIdentity({ playerId: 'u1', name: '  Alex  ' })?.name).toBe('Alex');
    expect(validatePlayerIdentity({ playerId: '', name: 'Alex' })).toBeNull();

    expect(validateRulesPatch({ allowStacking: true, targetScore: 500 })).toEqual({
      allowStacking: true,
      targetScore: 500,
    });
    expect(validateRulesPatch({ targetScore: -10 })).toBeNull();

    expect(validateGameAction({ type: 'play_card', cardId: 'c1', chosenColor: 'purple' })).toBeNull();
    expect(validateGameAction({ type: 'play_card', cardId: 'c1', chosenColor: 'red' })).toEqual({
      type: 'play_card',
      cardId: 'c1',
      chosenColor: 'red',
    });

    expect(validateChatPayload({ text: 'a'.repeat(141) })).toBeNull();
    expect(validateChatPayload({ text: '  UNO!  ', isQuick: true })).toEqual({
      text: 'UNO!',
      isQuick: true,
    });
  });

  it('enforces sliding-window rate limits', () => {
    const limiter = new SlidingWindowRateLimiter();
    expect(limiter.allow('k1', 2, 1000, 100)).toBe(true);
    expect(limiter.allow('k1', 2, 1000, 200)).toBe(true);
    expect(limiter.allow('k1', 2, 1000, 300)).toBe(false);
    expect(limiter.allow('k1', 2, 1000, 1200)).toBe(true);
  });
});
