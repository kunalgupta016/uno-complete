import { describe, expect, it } from 'vitest';
import {
  callUno,
  catchUno,
  chooseSwapTarget,
  createGameState,
  createOfficialDeck,
  drawTurnCard,
  getCardPoints,
  passDrawnTurn,
  playCard,
  removePlayerFromGame,
  respondWild4Challenge,
  sanitizeGameState,
} from './index.js';
import { Card, GameState, PlayerSetup } from './types.js';

const players2: PlayerSetup[] = [
  { id: 'p1', name: 'Alice', avatar: 'fox', isAI: false },
  { id: 'p2', name: 'Bob', avatar: 'owl', isAI: false },
];

const players3: PlayerSetup[] = [
  ...players2,
  { id: 'p3', name: 'Cara', avatar: 'cat', isAI: false },
];

describe('Official UNO Deck', () => {
  it('has exactly 108 cards with official distribution', () => {
    const deck = createOfficialDeck();
    expect(deck).toHaveLength(108);
    expect(deck.filter((c) => c.value === '0')).toHaveLength(4);
    expect(deck.filter((c) => c.value === '7')).toHaveLength(8);
    expect(deck.filter((c) => c.value === 'skip')).toHaveLength(8);
    expect(deck.filter((c) => c.value === 'reverse')).toHaveLength(8);
    expect(deck.filter((c) => c.value === 'draw2')).toHaveLength(8);
    expect(deck.filter((c) => c.value === 'wild')).toHaveLength(4);
    expect(deck.filter((c) => c.value === 'wild4')).toHaveLength(4);
  });

  it('computes official point values', () => {
    expect(getCardPoints({ id: '1', color: 'red', value: '0' })).toBe(0);
    expect(getCardPoints({ id: '2', color: 'blue', value: '9' })).toBe(9);
    expect(getCardPoints({ id: '3', color: 'green', value: 'skip' })).toBe(20);
    expect(getCardPoints({ id: '4', color: 'yellow', value: 'draw2' })).toBe(20);
    expect(getCardPoints({ id: '5', color: 'wild', value: 'wild' })).toBe(50);
    expect(getCardPoints({ id: '6', color: 'wild', value: 'wild4' })).toBe(50);
  });
});

describe('Official UNO Rules', () => {
  it('deals 7 cards each (or 9 to p0 if draw2 flipped) and never starts with wild4 on discard pile', () => {
    for (let i = 0; i < 20; i++) {
      const state = createGameState('g1', 'solo', players3);
      const firstIsDraw2 = state.discardPile[0].value === 'draw2';
      expect(state.players[0].hand.length).toBe(firstIsDraw2 ? 9 : 7);
      expect(state.players.slice(1).every((p) => p.hand.length === 7)).toBe(true);
      expect(state.discardPile[0].value).not.toBe('wild4');
    }
  });

  it('treats Reverse as Skip in a 2-player game', () => {
    const base = createGameState('g2', 'pass-and-play', players2);
    const revCard: Card = { id: 'test_rev', color: 'red', value: 'reverse' };
    const topCard: Card = { id: 'test_top', color: 'red', value: '5' };
    const state: GameState = {
      ...base,
      phase: 'playing',
      direction: 1,
      currentPlayerIndex: 0,
      activeColor: 'red',
      discardPile: [topCard],
      players: [
        { ...base.players[0], hand: [revCard, { id: 'x1', color: 'blue', value: '1' }] },
        { ...base.players[1], hand: [{ id: 'x2', color: 'green', value: '2' }] },
      ],
    };

    const next = playCard(state, 'p1', 'test_rev');
    expect(next.currentPlayerIndex).toBe(0); // p1 plays again!
  });

  it('handles UNO vulnerability and +2 Catch penalty', () => {
    const base = createGameState('g3', 'pass-and-play', players2);
    const playC: Card = { id: 'c_play', color: 'red', value: '4' };
    const lastC: Card = { id: 'c_last', color: 'blue', value: '9' };
    const state: GameState = {
      ...base,
      phase: 'playing',
      direction: 1,
      currentPlayerIndex: 0,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '2' }],
      players: [
        { ...base.players[0], hand: [playC, lastC], calledUno: false, unoVulnerable: false },
        { ...base.players[1], hand: [{ id: 'b1', color: 'blue', value: '3' }] },
      ],
    };

    // p1 plays down to 1 card without calling UNO
    const afterPlay = playCard(state, 'p1', 'c_play');
    expect(afterPlay.players[0].hand).toHaveLength(1);
    expect(afterPlay.players[0].unoVulnerable).toBe(true);

    // p2 catches p1 -> p1 draws 2 cards
    const afterCatch = catchUno(afterPlay, 'p2', 'p1');
    expect(afterCatch.players[0].hand).toHaveLength(3);
    expect(afterCatch.players[0].unoVulnerable).toBe(false);

    // If p1 calls UNO first, they cannot be caught
    const safePre = callUno(state, 'p1');
    const safePlay = playCard(safePre, 'p1', 'c_play');
    expect(safePlay.players[0].unoVulnerable).toBe(false);
  });

  it('handles Wild Draw Four Challenge (guilty vs innocent)', () => {
    const base = createGameState('g4', 'pass-and-play', players3);
    const w4: Card = { id: 'w4', color: 'wild', value: 'wild4' };
    const redCard: Card = { id: 'r1', color: 'red', value: '3' };
    const blueCard: Card = { id: 'b1', color: 'blue', value: '8' };

    // Case 1: Guilty (p1 has a red card while activeColor is red)
    const guiltyState: GameState = {
      ...base,
      phase: 'playing',
      direction: 1,
      currentPlayerIndex: 0,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '1' }],
      players: [
        { ...base.players[0], hand: [w4, redCard] },
        { ...base.players[1], hand: [blueCard] },
        base.players[2],
      ],
    };

    const afterGuiltyPlay = playCard(guiltyState, 'p1', 'w4', 'green');
    expect(afterGuiltyPlay.phase).toBe('wild4_challenge');
    const afterWinChallenge = respondWild4Challenge(afterGuiltyPlay, 'p2', true);
    expect(afterWinChallenge.players[0].hand).toHaveLength(5); // p1 had 1 left + 4 penalty
    expect(afterWinChallenge.currentPlayerIndex).toBe(1); // p2 gets their turn

    // Case 2: Innocent (p1 has NO red card)
    const innocentState: GameState = {
      ...guiltyState,
      players: [
        { ...base.players[0], hand: [w4, blueCard] },
        { ...base.players[1], hand: [{ id: 'y1', color: 'yellow', value: '7' }] },
        base.players[2],
      ],
    };
    const afterInnocentPlay = playCard(innocentState, 'p1', 'w4', 'green');
    const afterFailChallenge = respondWild4Challenge(afterInnocentPlay, 'p2', true);
    expect(afterFailChallenge.players[1].hand).toHaveLength(7); // p2 had 1 + 6 penalty
    expect(afterFailChallenge.currentPlayerIndex).toBe(2); // p2 loses turn, goes to p3
  });

  it('auto-reshuffles discard pile when draw pile is empty', () => {
    const base = createGameState('g5', 'solo', players2);
    const state: GameState = {
      ...base,
      phase: 'playing',
      direction: 1,
      currentPlayerIndex: 0,
      activeColor: 'red',
      drawPile: [],
      discardPile: [
        { id: 'd1', color: 'blue', value: '1' },
        { id: 'd2', color: 'green', value: '2' },
        { id: 'd3', color: 'red', value: '9' },
      ],
      players: [
        { ...base.players[0], hand: [{ id: 'h1', color: 'yellow', value: '4' }] },
        base.players[1],
      ],
    };

    const afterDraw = drawTurnCard(state, 'p1');
    expect(afterDraw.players[0].hand).toHaveLength(2);
    expect(afterDraw.discardPile).toHaveLength(1);
    expect(afterDraw.discardPile[0].id).toBe('d3');
  });

  it('sanitizes game state to hide opponents hands', () => {
    const state = createGameState('g6', 'online', players2);
    const sanitized = sanitizeGameState(state, 'p1');
    expect(sanitized.players[0].hand).toHaveLength(state.players[0].hand.length);
    expect(sanitized.players[1].hand).toBeUndefined();
    expect(sanitized.players[1].cardCount).toBe(state.players[1].hand.length);
  });

  it('removes a leaving player, returns their cards to drawPile, and advances turn without pausing', () => {
    const base = createGameState('g7', 'online', players3);
    const initialDrawCount = base.drawPile.length;
    const p2HandCount = base.players[1].hand.length;
    const p2CardIds = base.players[1].hand.map((c) => c.id);

    // Suppose it is currently p2's turn (index 1), CW
    const state: GameState = {
      ...base,
      currentPlayerIndex: 1,
      direction: 1,
      phase: 'playing',
    };

    const afterLeave = removePlayerFromGame(state, 'p2');
    expect(afterLeave.players.map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(afterLeave.drawPile).toHaveLength(initialDrawCount + p2HandCount);
    for (const cid of p2CardIds) {
      expect(afterLeave.drawPile.some((c) => c.id === cid)).toBe(true);
    }
    // Turn advances cleanly to p3 (now at index 1) without pausing
    expect(afterLeave.players[afterLeave.currentPlayerIndex].id).toBe('p3');
    expect(afterLeave.phase).toBe('playing');

    // If p3 then leaves, p1 is the sole survivor and wins
    const afterSecondLeave = removePlayerFromGame(afterLeave, 'p3');
    expect(afterSecondLeave.players.map((p) => p.id)).toEqual(['p1']);
    expect(afterSecondLeave.phase).toBe('match_over');
    expect(afterSecondLeave.matchWinnerId).toBe('p1');
  });

  it.each([
    { value: 'skip' as const, count: 3, expectedNext: 'p3', expectedDir: 1, nextHandSize: 1 },
    { value: 'skip' as const, count: 2, expectedNext: 'p1', expectedDir: 1, nextHandSize: 1 },
    { value: 'reverse' as const, count: 3, expectedNext: 'p3', expectedDir: -1, nextHandSize: 1 },
    { value: 'reverse' as const, count: 2, expectedNext: 'p1', expectedDir: 1, nextHandSize: 1 },
    { value: 'draw2' as const, count: 3, expectedNext: 'p3', expectedDir: 1, nextHandSize: 3 },
    { value: 'draw2' as const, count: 2, expectedNext: 'p1', expectedDir: 1, nextHandSize: 3 },
  ])(
    'applies $value correctly with $count players',
    ({ value, count, expectedNext, expectedDir, nextHandSize }) => {
      const setups = count === 2 ? players2 : players3;
      const base = createGameState('g_table', 'pass-and-play', setups);
      const playedCard: Card = { id: 'c_eff', color: 'red', value };
      const state: GameState = {
        ...base,
        phase: 'playing',
        direction: 1,
        currentPlayerIndex: 0,
        activeColor: 'red',
        discardPile: [{ id: 'top', color: 'red', value: '5' }],
        players: base.players.map((p, idx) =>
          idx === 0
            ? { ...p, hand: [playedCard, { id: 'k1', color: 'blue', value: '1' }] }
            : { ...p, hand: [{ id: `o_${idx}`, color: 'green', value: '2' }] }
        ),
      };

      const next = playCard(state, 'p1', 'c_eff');
      expect(next.players[next.currentPlayerIndex].id).toBe(expectedNext);
      expect(next.direction).toBe(expectedDir);
      expect(next.players[1].hand).toHaveLength(nextHandSize);
    }
  );

  it('handles drawn_choice (keep vs play) and hides pendingDrawnCardId from opponents', () => {
    const base = createGameState('g_draw', 'online', players3);
    const playableDrawn: Card = { id: 'c_drawn_match', color: 'red', value: '8' };
    const state: GameState = {
      ...base,
      phase: 'playing',
      direction: 1,
      currentPlayerIndex: 0,
      activeColor: 'red',
      drawPile: [playableDrawn],
      discardPile: [{ id: 'top', color: 'red', value: '4' }],
      players: [
        { ...base.players[0], hand: [{ id: 'b1', color: 'blue', value: '1' }] },
        base.players[1],
        base.players[2],
      ],
    };

    const afterDraw = drawTurnCard(state, 'p1');
    expect(afterDraw.phase).toBe('drawn_choice');
    expect(afterDraw.pendingDrawnCardId).toBe('c_drawn_match');

    // Sanitized state exposes pendingDrawnCardId only to p1, not opponents
    expect(sanitizeGameState(afterDraw, 'p1').pendingDrawnCardId).toBe('c_drawn_match');
    expect(sanitizeGameState(afterDraw, 'p2').pendingDrawnCardId).toBeNull();

    // Choosing Keep passes turn cleanly
    const afterKeep = passDrawnTurn(afterDraw, 'p1');
    expect(afterKeep.phase).toBe('playing');
    expect(afterKeep.pendingDrawnCardId).toBeNull();
    expect(afterKeep.currentPlayerIndex).toBe(1);
    expect(afterKeep.players[0].hand).toHaveLength(2);
  });

  it('strips offenderHadMatchingColor from sanitized wild4Challenge state', () => {
    const base = createGameState('g_leak', 'online', players3);
    const w4: Card = { id: 'w4', color: 'wild', value: 'wild4' };
    const state: GameState = {
      ...base,
      phase: 'playing',
      direction: 1,
      currentPlayerIndex: 0,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '1' }],
      players: [
        { ...base.players[0], hand: [w4, { id: 'r1', color: 'red', value: '3' }] },
        base.players[1],
        base.players[2],
      ],
    };

    const challengeState = playCard(state, 'p1', 'w4', 'green');
    expect(challengeState.phase).toBe('wild4_challenge');
    expect(challengeState.wild4Challenge?.offenderHadMatchingColor).toBe(true);

    const sanitizedForTarget = sanitizeGameState(challengeState, 'p2');
    expect(sanitizedForTarget.wild4Challenge).toEqual({
      offenderId: 'p1',
      targetId: 'p2',
      previousActiveColor: 'red',
    });
    expect(
      Object.prototype.hasOwnProperty.call(
        sanitizedForTarget.wild4Challenge!,
        'offenderHadMatchingColor'
      )
    ).toBe(false);
  });

  it('enforces UNO call timing (no off-turn 2-card call) and 7-0 swaps/rotations', () => {
    const base = createGameState('g_70', 'pass-and-play', players3, { sevenZeroRule: true });
    const card7: Card = { id: 'c7', color: 'red', value: '7' };
    const card0: Card = { id: 'c0', color: 'red', value: '0' };
    const state: GameState = {
      ...base,
      phase: 'playing',
      direction: 1,
      currentPlayerIndex: 0,
      activeColor: 'red',
      discardPile: [{ id: 'top', color: 'red', value: '2' }],
      players: [
        { ...base.players[0], hand: [card7, card0] },
        { ...base.players[1], hand: [{ id: 'p2_a', color: 'blue', value: '9' }, { id: 'p2_b', color: 'yellow', value: '4' }] },
        { ...base.players[2], hand: [{ id: 'p3_a', color: 'green', value: '6' }] },
      ],
    };

    // p2 has 2 cards, but it is p1's turn -> p2 cannot pre-call UNO off-turn
    const offTurnUno = callUno(state, 'p2');
    expect(offTurnUno.players[1].calledUno).toBe(false);

    // p1 plays 7 -> enters choosing_swap_target, swaps with p3
    const after7 = playCard(state, 'p1', 'c7');
    expect(after7.phase).toBe('choosing_swap_target');
    const afterSwap = chooseSwapTarget(after7, 'p1', 'p3');
    expect(afterSwap.phase).toBe('playing');
    expect(afterSwap.players[0].hand.map((c) => c.id)).toEqual(['p3_a']);
    expect(afterSwap.players[2].hand.map((c) => c.id)).toEqual(['c0']);
  });
});
