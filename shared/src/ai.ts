import { CARD_COLORS, getCardPoints } from './deck.js';
import {
  callUno,
  chooseStartingColor,
  chooseSwapTarget,
  drawTurnCard,
  getNextPlayerIndex,
  isCardPlayable,
  passDrawnTurn,
  playCard,
  respondWild4Challenge,
} from './rules.js';
import { AIDifficulty, Card, CardColor, GameState, Player } from './types.js';

function pickBestColor(hand: Card[]): CardColor {
  const counts: Record<CardColor, number> = {
    red: 0,
    yellow: 0,
    green: 0,
    blue: 0,
  };
  for (const c of hand) {
    if (c.color !== 'wild') {
      counts[c.color] += 1;
    }
  }
  let best: CardColor = CARD_COLORS[0];
  let max = -1;
  for (const color of CARD_COLORS) {
    if (counts[color] > max) {
      max = counts[color];
      best = color;
    }
  }
  return best;
}

function chooseCardToPlay(
  playable: Card[],
  player: Player,
  state: GameState,
  difficulty: AIDifficulty
): Card {
  if (difficulty === 'casual' || playable.length === 1) {
    return playable[Math.floor(Math.random() * playable.length)];
  }

  const nextIdx = getNextPlayerIndex(
    state.currentPlayerIndex,
    state.direction,
    state.players.length,
    1
  );
  const nextPlayer = state.players[nextIdx];
  const nextLow = nextPlayer && nextPlayer.hand.length <= 2;

  const hasMatchingColor = player.hand.some((c) => c.color === state.activeColor);

  const scored = playable.map((card) => {
    let score = getCardPoints(card);

    // Prefer non-wild cards first so we save wilds for emergencies
    if (card.color !== 'wild') score += 40;

    // Official ethics / smart play: avoid illegal Wild+4 bluff unless desperate
    if (card.value === 'wild4' && hasMatchingColor) {
      score -= difficulty === 'ruthless' ? 80 : 120;
    }

    // Ruthless/Smart: hit next player with action cards when they are close to winning
    if (nextLow) {
      if (card.value === 'draw2' || card.value === 'wild4') score += 90;
      if (card.value === 'skip' || card.value === 'reverse') score += 70;
    }

    // Prefer playing color that we have the most of
    if (card.color !== 'wild') {
      const sameColorCount = player.hand.filter((c) => c.color === card.color).length;
      score += sameColorCount * 6;
    }

    return { card, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].card;
}

/**
 * Executes a single AI turn step and returns the updated GameState.
 */
export function performAITurn(state: GameState): GameState {
  if (state.phase === 'round_over' || state.phase === 'match_over') {
    return state;
  }

  const player = state.players[state.currentPlayerIndex];
  if (!player || !player.isAI) return state;

  const difficulty: AIDifficulty = player.aiDifficulty ?? 'smart';

  if (state.phase === 'choosing_color') {
    const color =
      difficulty === 'casual'
        ? CARD_COLORS[Math.floor(Math.random() * 4)]
        : pickBestColor(player.hand);
    return chooseStartingColor(state, player.id, color);
  }

  if (state.phase === 'choosing_swap_target') {
    const opponents = state.players.filter((p) => p.id !== player.id);
    opponents.sort((a, b) => a.hand.length - b.hand.length);
    return chooseSwapTarget(state, player.id, opponents[0].id);
  }

  if (state.phase === 'wild4_challenge') {
    // Casual rarely challenges; smart/ruthless challenge if offender has few cards or probabilistically
    const offender = state.players.find((p) => p.id === state.wild4Challenge?.offenderId);
    let challengeChance = 0.2;
    if (difficulty === 'smart') challengeChance = 0.35;
    if (difficulty === 'ruthless') {
      challengeChance = offender && offender.hand.length > 4 ? 0.55 : 0.25;
    }
    return respondWild4Challenge(state, player.id, Math.random() < challengeChance);
  }

  if (state.phase === 'drawn_choice') {
    const drawnCard = player.hand.find((c) => c.id === state.pendingDrawnCardId);
    if (drawnCard && isCardPlayable(drawnCard, state)) {
      const color =
        drawnCard.color === 'wild' ? pickBestColor(player.hand) : undefined;
      let next = state;
      if (player.hand.length === 2) {
        next = callUno(next, player.id);
      }
      return playCard(next, player.id, drawnCard.id, color);
    }
    return passDrawnTurn(state, player.id);
  }

  // Normal 'playing' phase
  const playable = player.hand.filter((c) => isCardPlayable(c, state));
  if (playable.length === 0) {
    return drawTurnCard(state, player.id);
  }

  const chosen = chooseCardToPlay(playable, player, state, difficulty);
  const chosenColor =
    chosen.color === 'wild'
      ? difficulty === 'casual'
        ? CARD_COLORS[Math.floor(Math.random() * 4)]
        : pickBestColor(player.hand.filter((c) => c.id !== chosen.id))
      : undefined;

  let next = state;
  // AI remembers to call UNO based on difficulty
  if (player.hand.length === 2) {
    const callRate = difficulty === 'casual' ? 0.55 : difficulty === 'smart' ? 0.85 : 0.96;
    if (Math.random() < callRate) {
      next = callUno(next, player.id);
    }
  }

  return playCard(next, player.id, chosen.id, chosenColor);
}
