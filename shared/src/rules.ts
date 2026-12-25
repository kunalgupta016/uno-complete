import {
  Card,
  CardColor,
  DEFAULT_OFFICIAL_RULES,
  GameEventLog,
  GameState,
  Player,
  PlayerSetup,
  PlayMode,
  RulesConfig,
  SanitizedGameState,
} from './types.js';
import {
  calculateHandPoints,
  CARD_COLORS,
  createOfficialDeck,
  shuffleDeck,
} from './deck.js';

let logSeq = 0;
function makeLog(
  type: GameEventLog['type'],
  message: string,
  playerId?: string,
  color?: CardColor
): GameEventLog {
  logSeq += 1;
  return {
    id: `log_${Date.now()}_${logSeq}`,
    timestamp: Date.now(),
    type,
    message,
    playerId,
    color,
  };
}

function appendLog(logs: GameEventLog[], entry: GameEventLog): GameEventLog[] {
  return [...logs.slice(-29), entry];
}

export function getNextPlayerIndex(
  currentIndex: number,
  direction: 1 | -1,
  playerCount: number,
  steps = 1
): number {
  return (((currentIndex + direction * steps) % playerCount) + playerCount) % playerCount;
}

export function createGameState(
  id: string,
  mode: PlayMode,
  playerSetups: PlayerSetup[],
  rules: Partial<RulesConfig> = {}
): GameState {
  const mergedRules: RulesConfig = { ...DEFAULT_OFFICIAL_RULES, ...rules };
  const players: Player[] = playerSetups.map((p) => ({
    id: p.id,
    name: p.name,
    avatar: p.avatar,
    character: p.character,
    isAI: p.isAI,
    aiDifficulty: p.aiDifficulty,
    hand: [],
    score: 0,
    calledUno: false,
    unoVulnerable: false,
    connected: true,
  }));

  const initial: GameState = {
    id,
    mode,
    rules: mergedRules,
    players,
    currentPlayerIndex: 0,
    direction: 1,
    drawPile: [],
    discardPile: [],
    activeColor: 'red',
    phase: 'playing',
    pendingDrawnCardId: null,
    pendingDrawCount: 0,
    wild4Challenge: null,
    roundNumber: 0,
    roundWinnerId: null,
    matchWinnerId: null,
    lastRoundPoints: 0,
    logs: [],
  };

  return startNewRound(initial);
}

export function startNewRound(prevState: GameState): GameState {
  let deck = shuffleDeck(createOfficialDeck());
  const players: Player[] = prevState.players.map((p) => ({
    ...p,
    hand: deck.splice(0, 7),
    calledUno: false,
    unoVulnerable: false,
  }));

  // Flip first card; official rule: if Wild Draw Four, return to deck, shuffle, and flip again.
  let firstCard = deck.shift()!;
  let safety = 0;
  while (firstCard.value === 'wild4' && safety < 20) {
    deck.push(firstCard);
    deck = shuffleDeck(deck);
    firstCard = deck.shift()!;
    safety += 1;
  }

  const discardPile = [firstCard];
  let drawPile = deck;
  let direction: 1 | -1 = 1;
  let currentPlayerIndex = 0;
  let activeColor: CardColor =
    firstCard.color === 'wild' ? CARD_COLORS[0] : firstCard.color;
  let phase: GameState['phase'] = 'playing';
  let logs = appendLog(
    prevState.logs,
    makeLog('system', `Round ${prevState.roundNumber + 1} started!`)
  );

  // Apply official first-card-flipped effects
  if (firstCard.value === 'wild') {
    phase = 'choosing_color';
    logs = appendLog(
      logs,
      makeLog('system', `${players[0].name} chooses the starting color (Wild flipped).`, players[0].id)
    );
  } else if (firstCard.value === 'skip') {
    logs = appendLog(
      logs,
      makeLog('skip', `Skip flipped! ${players[0].name} is skipped.`, players[0].id, activeColor)
    );
    currentPlayerIndex = getNextPlayerIndex(0, direction, players.length, 1);
  } else if (firstCard.value === 'reverse') {
    if (players.length === 2) {
      logs = appendLog(
        logs,
        makeLog('reverse', `Reverse flipped! ${players[0].name} is skipped.`, players[0].id, activeColor)
      );
      currentPlayerIndex = 1;
    } else {
      direction = -1;
      currentPlayerIndex = players.length - 1;
      logs = appendLog(
        logs,
        makeLog('reverse', `Reverse flipped! Direction reversed to ${players[currentPlayerIndex].name}.`, players[currentPlayerIndex].id, activeColor)
      );
    }
  } else if (firstCard.value === 'draw2') {
    const drawn = drawPile.splice(0, 2);
    players[0] = { ...players[0], hand: [...players[0].hand, ...drawn] };
    logs = appendLog(
      logs,
      makeLog('draw', `Draw Two flipped! ${players[0].name} draws 2 cards and loses turn.`, players[0].id, activeColor)
    );
    currentPlayerIndex = getNextPlayerIndex(0, direction, players.length, 1);
  }

  return {
    ...prevState,
    players,
    currentPlayerIndex,
    direction,
    drawPile,
    discardPile,
    activeColor,
    phase,
    pendingDrawnCardId: null,
    pendingDrawCount: 0,
    wild4Challenge: null,
    roundNumber: prevState.roundNumber + 1,
    roundWinnerId: null,
    lastRoundPoints: 0,
    logs,
  };
}

/**
 * Draws `count` cards from drawPile, automatically reshuffling discardPile (except top card) if needed.
 */
function drawFromPiles(
  drawPile: Card[],
  discardPile: Card[],
  count: number
): { drawn: Card[]; drawPile: Card[]; discardPile: Card[]; reshuffled: boolean } {
  let currentDraw = [...drawPile];
  let currentDiscard = [...discardPile];
  const drawn: Card[] = [];
  let reshuffled = false;

  for (let i = 0; i < count; i++) {
    if (currentDraw.length === 0) {
      if (currentDiscard.length <= 1) {
        break; // No cards left anywhere
      }
      const topCard = currentDiscard[currentDiscard.length - 1];
      const underCards = currentDiscard.slice(0, -1);
      currentDraw = shuffleDeck(underCards);
      currentDiscard = [topCard];
      reshuffled = true;
    }
    const card = currentDraw.shift();
    if (card) drawn.push(card);
  }

  return { drawn, drawPile: currentDraw, discardPile: currentDiscard, reshuffled };
}

export function isCardPlayable(card: Card, state: GameState): boolean {
  const topCard = state.discardPile[state.discardPile.length - 1];
  if (!topCard) return true;

  if (state.phase === 'drawn_choice') {
    if (card.id !== state.pendingDrawnCardId) return false;
  } else if (state.phase !== 'playing') {
    return false;
  }

  // If stacking penalty is active, only matching draw cards can be stacked
  if (state.pendingDrawCount > 0) {
    if (!state.rules.allowStacking) return false;
    if (topCard.value === 'draw2') {
      return card.value === 'draw2' || (state.rules.allowStackWild4 && card.value === 'wild4');
    }
    if (topCard.value === 'wild4') {
      return state.rules.allowStackWild4 && card.value === 'wild4';
    }
    return false;
  }

  if (card.color === 'wild') {
    return true;
  }

  return card.color === state.activeColor || card.value === topCard.value;
}

export function chooseStartingColor(
  state: GameState,
  playerId: string,
  color: CardColor
): GameState {
  if (state.phase !== 'choosing_color') return state;
  const currentPlayer = state.players[state.currentPlayerIndex];
  if (currentPlayer.id !== playerId) return state;

  return {
    ...state,
    activeColor: color,
    phase: 'playing',
    logs: appendLog(
      state.logs,
      makeLog('system', `${currentPlayer.name} set the starting color to ${color.toUpperCase()}.`, playerId, color)
    ),
  };
}

function finalizeRoundWin(state: GameState, winnerIndex: number): GameState {
  const winner = state.players[winnerIndex];
  const pointsEarned = state.players.reduce((total, p, idx) => {
    if (idx === winnerIndex) return total;
    return total + calculateHandPoints(p.hand);
  }, 0);

  const updatedPlayers = state.players.map((p, idx) =>
    idx === winnerIndex ? { ...p, score: p.score + pointsEarned } : p
  );

  const target = state.rules.targetScore;
  const isMatchOver = target === 0 || updatedPlayers[winnerIndex].score >= target;

  return {
    ...state,
    players: updatedPlayers,
    phase: isMatchOver ? 'match_over' : 'round_over',
    roundWinnerId: winner.id,
    matchWinnerId: isMatchOver ? winner.id : null,
    lastRoundPoints: pointsEarned,
    pendingDrawnCardId: null,
    pendingDrawCount: 0,
    wild4Challenge: null,
    logs: appendLog(
      state.logs,
      makeLog(
        'round_win',
        `${winner.name} wins Round ${state.roundNumber} (+${pointsEarned} pts)!`,
        winner.id
      )
    ),
  };
}

export function playCard(
  state: GameState,
  playerId: string,
  cardId: string,
  chosenColor?: CardColor
): GameState {
  const playerIdx = state.currentPlayerIndex;
  const player = state.players[playerIdx];
  if (!player || player.id !== playerId) return state;

  const card = player.hand.find((c) => c.id === cardId);
  if (!card || !isCardPlayable(card, state)) return state;

  if (card.color === 'wild' && !chosenColor) {
    return state; // Must supply chosenColor for wilds
  }

  const previousActiveColor = state.activeColor;
  const hadMatchingColorBeforePlay = player.hand.some(
    (c) => c.id !== card.id && c.color === previousActiveColor
  );

  const newHand = player.hand.filter((c) => c.id !== cardId);
  const becameOneCard = newHand.length === 1;
  const unoVulnerable = becameOneCard && !player.calledUno;

  // Clear other players' UNO vulnerability once a new play happens
  let updatedPlayers = state.players.map((p, idx) =>
    idx === playerIdx
      ? {
          ...p,
          hand: newHand,
          unoVulnerable,
          calledUno: newHand.length <= 1 ? p.calledUno : false,
        }
      : { ...p, unoVulnerable: false }
  );

  const newDiscardPile = [...state.discardPile, card];
  const nextActiveColor: CardColor =
    card.color === 'wild' ? chosenColor! : card.color;

  let logs = appendLog(
    state.logs,
    makeLog(
      'play',
      `${player.name} played ${card.color === 'wild' ? '' : card.color.toUpperCase() + ' '}${card.value.toUpperCase()}${card.color === 'wild' ? ` (${nextActiveColor.toUpperCase()})` : ''}.`,
      player.id,
      nextActiveColor
    )
  );

  let nextState: GameState = {
    ...state,
    players: updatedPlayers,
    discardPile: newDiscardPile,
    activeColor: nextActiveColor,
    pendingDrawnCardId: null,
    phase: 'playing',
    logs,
  };

  // Check if player emptied their hand!
  if (newHand.length === 0) {
    return finalizeRoundWin(nextState, playerIdx);
  }

  // Handle 7-0 House Rule
  if (state.rules.sevenZeroRule && card.value === '0') {
    const count = updatedPlayers.length;
    const rotatedHands = updatedPlayers.map((_, idx) => {
      const fromIdx = getNextPlayerIndex(idx, state.direction === 1 ? -1 : 1, count, 1);
      return updatedPlayers[fromIdx].hand;
    });
    updatedPlayers = updatedPlayers.map((p, idx) => ({
      ...p,
      hand: rotatedHands[idx],
      calledUno: rotatedHands[idx].length === 1,
      unoVulnerable: false,
    }));
    nextState = {
      ...nextState,
      players: updatedPlayers,
      logs: appendLog(nextState.logs, makeLog('swap', '0 played! All hands rotated!', player.id)),
    };
  } else if (state.rules.sevenZeroRule && card.value === '7' && updatedPlayers.length > 1) {
    return {
      ...nextState,
      phase: 'choosing_swap_target',
      logs: appendLog(
        nextState.logs,
        makeLog('swap', `${player.name} played 7 — choosing a player to swap hands with.`, player.id)
      ),
    };
  }

  const count = updatedPlayers.length;

  // Apply action card effects
  if (card.value === 'skip') {
    const skippedIdx = getNextPlayerIndex(playerIdx, state.direction, count, 1);
    const nextIdx = getNextPlayerIndex(playerIdx, state.direction, count, 2);
    return {
      ...nextState,
      currentPlayerIndex: nextIdx,
      logs: appendLog(
        nextState.logs,
        makeLog('skip', `${updatedPlayers[skippedIdx].name} was skipped!`, updatedPlayers[skippedIdx].id, nextActiveColor)
      ),
    };
  }

  if (card.value === 'reverse') {
    if (count === 2) {
      // Official 2-player rule: Reverse acts as Skip
      return {
        ...nextState,
        currentPlayerIndex: playerIdx,
        logs: appendLog(
          nextState.logs,
          makeLog('reverse', `Reverse! ${player.name} plays again.`, player.id, nextActiveColor)
        ),
      };
    }
    const newDir: 1 | -1 = state.direction === 1 ? -1 : 1;
    const nextIdx = getNextPlayerIndex(playerIdx, newDir, count, 1);
    return {
      ...nextState,
      direction: newDir,
      currentPlayerIndex: nextIdx,
      logs: appendLog(
        nextState.logs,
        makeLog('reverse', `Direction reversed!`, player.id, nextActiveColor)
      ),
    };
  }

  if (card.value === 'draw2') {
    const nextIdx = getNextPlayerIndex(playerIdx, state.direction, count, 1);
    if (state.rules.allowStacking) {
      return {
        ...nextState,
        currentPlayerIndex: nextIdx,
        pendingDrawCount: state.pendingDrawCount + 2,
      };
    }
    // Official rule: next player draws 2 and loses turn
    const { drawn, drawPile, discardPile } = drawFromPiles(
      nextState.drawPile,
      nextState.discardPile,
      2
    );
    const victim = updatedPlayers[nextIdx];
    const afterVictimPlayers = updatedPlayers.map((p, idx) =>
      idx === nextIdx
        ? { ...p, hand: [...p.hand, ...drawn], calledUno: false, unoVulnerable: false }
        : p
    );
    const afterNextIdx = getNextPlayerIndex(playerIdx, state.direction, count, 2);
    return {
      ...nextState,
      players: afterVictimPlayers,
      drawPile,
      discardPile,
      currentPlayerIndex: afterNextIdx,
      logs: appendLog(
        nextState.logs,
        makeLog('draw', `${victim.name} draws 2 cards and is skipped!`, victim.id, nextActiveColor)
      ),
    };
  }

  if (card.value === 'wild4') {
    const nextIdx = getNextPlayerIndex(playerIdx, state.direction, count, 1);
    const target = updatedPlayers[nextIdx];

    if (state.rules.allowStacking && state.rules.allowStackWild4) {
      return {
        ...nextState,
        currentPlayerIndex: nextIdx,
        pendingDrawCount: state.pendingDrawCount + 4,
      };
    }

    if (state.rules.allowWild4Challenge) {
      return {
        ...nextState,
        currentPlayerIndex: nextIdx,
        phase: 'wild4_challenge',
        wild4Challenge: {
          offenderId: player.id,
          targetId: target.id,
          previousActiveColor,
          offenderHadMatchingColor: hadMatchingColorBeforePlay,
        },
      };
    }

    // Immediate +4 without challenge
    const { drawn, drawPile, discardPile } = drawFromPiles(
      nextState.drawPile,
      nextState.discardPile,
      4
    );
    const afterVictimPlayers = updatedPlayers.map((p, idx) =>
      idx === nextIdx
        ? { ...p, hand: [...p.hand, ...drawn], calledUno: false, unoVulnerable: false }
        : p
    );
    const afterNextIdx = getNextPlayerIndex(playerIdx, state.direction, count, 2);
    return {
      ...nextState,
      players: afterVictimPlayers,
      drawPile,
      discardPile,
      currentPlayerIndex: afterNextIdx,
      logs: appendLog(
        nextState.logs,
        makeLog('draw', `${target.name} draws 4 cards and is skipped!`, target.id, nextActiveColor)
      ),
    };
  }

  // Standard number or Wild card
  return {
    ...nextState,
    currentPlayerIndex: getNextPlayerIndex(playerIdx, state.direction, count, 1),
  };
}

export function chooseSwapTarget(
  state: GameState,
  playerId: string,
  targetId: string
): GameState {
  if (state.phase !== 'choosing_swap_target') return state;
  const playerIdx = state.currentPlayerIndex;
  const player = state.players[playerIdx];
  if (!player || player.id !== playerId) return state;

  const targetIdx = state.players.findIndex((p) => p.id === targetId);
  if (targetIdx === -1 || targetIdx === playerIdx) return state;

  const playerHand = player.hand;
  const targetHand = state.players[targetIdx].hand;

  const updatedPlayers = state.players.map((p, idx) => {
    if (idx === playerIdx) {
      return { ...p, hand: targetHand, calledUno: targetHand.length === 1, unoVulnerable: false };
    }
    if (idx === targetIdx) {
      return { ...p, hand: playerHand, calledUno: playerHand.length === 1, unoVulnerable: false };
    }
    return p;
  });

  return {
    ...state,
    players: updatedPlayers,
    phase: 'playing',
    currentPlayerIndex: getNextPlayerIndex(playerIdx, state.direction, updatedPlayers.length, 1),
    logs: appendLog(
      state.logs,
      makeLog('swap', `${player.name} swapped hands with ${state.players[targetIdx].name}!`, playerId)
    ),
  };
}

export function respondWild4Challenge(
  state: GameState,
  playerId: string,
  doChallenge: boolean
): GameState {
  if (state.phase !== 'wild4_challenge' || !state.wild4Challenge) return state;
  const { offenderId, targetId, offenderHadMatchingColor } = state.wild4Challenge;
  if (playerId !== targetId) return state;

  const offenderIdx = state.players.findIndex((p) => p.id === offenderId);
  const targetIdx = state.players.findIndex((p) => p.id === targetId);
  const count = state.players.length;

  if (!doChallenge) {
    // Target accepts +4 and loses turn
    const { drawn, drawPile, discardPile } = drawFromPiles(state.drawPile, state.discardPile, 4);
    const updatedPlayers = state.players.map((p, idx) =>
      idx === targetIdx
        ? { ...p, hand: [...p.hand, ...drawn], calledUno: false, unoVulnerable: false }
        : p
    );
    return {
      ...state,
      players: updatedPlayers,
      drawPile,
      discardPile,
      phase: 'playing',
      wild4Challenge: null,
      currentPlayerIndex: getNextPlayerIndex(targetIdx, state.direction, count, 1),
      logs: appendLog(
        state.logs,
        makeLog('draw', `${state.players[targetIdx].name} accepted +4 and loses turn.`, targetId)
      ),
    };
  }

  if (offenderHadMatchingColor) {
    // Challenge SUCCEEDED: offender draws 4, target gets to play!
    const { drawn, drawPile, discardPile } = drawFromPiles(state.drawPile, state.discardPile, 4);
    const updatedPlayers = state.players.map((p, idx) =>
      idx === offenderIdx
        ? { ...p, hand: [...p.hand, ...drawn], calledUno: false, unoVulnerable: false }
        : p
    );
    return {
      ...state,
      players: updatedPlayers,
      drawPile,
      discardPile,
      phase: 'playing',
      wild4Challenge: null,
      currentPlayerIndex: targetIdx,
      logs: appendLog(
        state.logs,
        makeLog(
          'challenge_win',
          `${state.players[targetIdx].name} won the +4 Challenge! ${state.players[offenderIdx].name} draws 4!`,
          targetId
        )
      ),
    };
  } else {
    // Challenge FAILED: target draws 6 and loses turn!
    const { drawn, drawPile, discardPile } = drawFromPiles(state.drawPile, state.discardPile, 6);
    const updatedPlayers = state.players.map((p, idx) =>
      idx === targetIdx
        ? { ...p, hand: [...p.hand, ...drawn], calledUno: false, unoVulnerable: false }
        : p
    );
    return {
      ...state,
      players: updatedPlayers,
      drawPile,
      discardPile,
      phase: 'playing',
      wild4Challenge: null,
      currentPlayerIndex: getNextPlayerIndex(targetIdx, state.direction, count, 1),
      logs: appendLog(
        state.logs,
        makeLog(
          'challenge_fail',
          `Challenge failed! ${state.players[targetIdx].name} draws 6 cards!`,
          targetId
        )
      ),
    };
  }
}

export function drawTurnCard(state: GameState, playerId: string): GameState {
  if (state.phase !== 'playing') return state;
  const playerIdx = state.currentPlayerIndex;
  const player = state.players[playerIdx];
  if (!player || player.id !== playerId) return state;

  // Clear other players' UNO vulnerability on draw action
  const basePlayers = state.players.map((p) => ({ ...p, unoVulnerable: false }));

  // If taking a stacked draw penalty
  if (state.pendingDrawCount > 0) {
    const amount = state.pendingDrawCount;
    const { drawn, drawPile, discardPile } = drawFromPiles(
      state.drawPile,
      state.discardPile,
      amount
    );
    const updatedPlayers = basePlayers.map((p, idx) =>
      idx === playerIdx
        ? { ...p, hand: [...p.hand, ...drawn], calledUno: false, unoVulnerable: false }
        : p
    );
    return {
      ...state,
      players: updatedPlayers,
      drawPile,
      discardPile,
      pendingDrawCount: 0,
      currentPlayerIndex: getNextPlayerIndex(playerIdx, state.direction, updatedPlayers.length, 1),
      logs: appendLog(
        state.logs,
        makeLog('draw', `${player.name} drew ${drawn.length} penalty cards.`, playerId)
      ),
    };
  }

  // House rule: Draw-to-match
  if (state.rules.drawToMatch) {
    let curDraw = state.drawPile;
    let curDiscard = state.discardPile;
    const allDrawn: Card[] = [];
    let foundPlayable: Card | null = null;

    while (allDrawn.length < 25) {
      const res = drawFromPiles(curDraw, curDiscard, 1);
      curDraw = res.drawPile;
      curDiscard = res.discardPile;
      if (res.drawn.length === 0) break;
      const c = res.drawn[0];
      allDrawn.push(c);
      if (isCardPlayable(c, state)) {
        foundPlayable = c;
        break;
      }
    }

    const updatedPlayers = basePlayers.map((p, idx) =>
      idx === playerIdx
        ? { ...p, hand: [...p.hand, ...allDrawn], calledUno: false, unoVulnerable: false }
        : p
    );

    if (foundPlayable) {
      return {
        ...state,
        players: updatedPlayers,
        drawPile: curDraw,
        discardPile: curDiscard,
        phase: 'drawn_choice',
        pendingDrawnCardId: foundPlayable.id,
        logs: appendLog(
          state.logs,
          makeLog('draw', `${player.name} drew ${allDrawn.length} card(s) and found a match.`, playerId)
        ),
      };
    }

    return {
      ...state,
      players: updatedPlayers,
      drawPile: curDraw,
      discardPile: curDiscard,
      currentPlayerIndex: getNextPlayerIndex(playerIdx, state.direction, updatedPlayers.length, 1),
      logs: appendLog(
        state.logs,
        makeLog('draw', `${player.name} drew ${allDrawn.length} card(s) with no match.`, playerId)
      ),
    };
  }

  // Official single card draw
  const { drawn, drawPile, discardPile } = drawFromPiles(state.drawPile, state.discardPile, 1);
  if (drawn.length === 0) {
    return {
      ...state,
      players: basePlayers,
      currentPlayerIndex: getNextPlayerIndex(playerIdx, state.direction, basePlayers.length, 1),
      logs: appendLog(state.logs, makeLog('system', `No cards left to draw; ${player.name} passes.`, playerId)),
    };
  }

  const drawnCard = drawn[0];
  const updatedPlayers = basePlayers.map((p, idx) =>
    idx === playerIdx
      ? { ...p, hand: [...p.hand, drawnCard], calledUno: false, unoVulnerable: false }
      : p
  );

  const canPlayDrawn = isCardPlayable(drawnCard, state);
  if (canPlayDrawn) {
    return {
      ...state,
      players: updatedPlayers,
      drawPile,
      discardPile,
      phase: 'drawn_choice',
      pendingDrawnCardId: drawnCard.id,
      logs: appendLog(
        state.logs,
        makeLog('draw', `${player.name} drew a playable card.`, playerId)
      ),
    };
  }

  return {
    ...state,
    players: updatedPlayers,
    drawPile,
    discardPile,
    currentPlayerIndex: getNextPlayerIndex(playerIdx, state.direction, updatedPlayers.length, 1),
    logs: appendLog(
      state.logs,
      makeLog('draw', `${player.name} drew 1 card and passed.`, playerId)
    ),
  };
}

export function passDrawnTurn(state: GameState, playerId: string): GameState {
  if (state.phase !== 'drawn_choice') return state;
  const playerIdx = state.currentPlayerIndex;
  const player = state.players[playerIdx];
  if (!player || player.id !== playerId) return state;

  return {
    ...state,
    phase: 'playing',
    pendingDrawnCardId: null,
    currentPlayerIndex: getNextPlayerIndex(playerIdx, state.direction, state.players.length, 1),
    logs: appendLog(state.logs, makeLog('draw', `${player.name} kept the drawn card.`, playerId)),
  };
}

export function callUno(state: GameState, playerId: string): GameState {
  if (state.phase === 'round_over' || state.phase === 'match_over') return state;
  const idx = state.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return state;
  const player = state.players[idx];
  const isCurrentTurn = state.currentPlayerIndex === idx;
  const canCallNow =
    player.hand.length === 1 || (player.hand.length === 2 && isCurrentTurn);
  if (!canCallNow) return state;
  if (player.calledUno && !player.unoVulnerable) return state;

  const updatedPlayers = state.players.map((p, i) =>
    i === idx ? { ...p, calledUno: true, unoVulnerable: false } : p
  );

  return {
    ...state,
    players: updatedPlayers,
    logs: appendLog(state.logs, makeLog('uno', `${player.name} yelled UNO!`, playerId)),
  };
}

export function catchUno(
  state: GameState,
  catcherId: string,
  targetId: string
): GameState {
  if (state.phase === 'round_over' || state.phase === 'match_over') return state;
  if (catcherId === targetId) return state;
  const targetIdx = state.players.findIndex((p) => p.id === targetId);
  const catcher = state.players.find((p) => p.id === catcherId);
  if (targetIdx === -1 || !catcher) return state;

  const target = state.players[targetIdx];
  if (!target.unoVulnerable) return state;

  const { drawn, drawPile, discardPile } = drawFromPiles(state.drawPile, state.discardPile, 2);
  const updatedPlayers = state.players.map((p, i) =>
    i === targetIdx
      ? { ...p, hand: [...p.hand, ...drawn], calledUno: false, unoVulnerable: false }
      : p
  );

  return {
    ...state,
    players: updatedPlayers,
    drawPile,
    discardPile,
    logs: appendLog(
      state.logs,
      makeLog('catch', `${catcher.name} caught ${target.name} not saying UNO! (+2 cards)`, catcherId)
    ),
  };
}

export function removePlayerFromGame(
  state: GameState,
  playerId: string
): GameState {
  const leavingIndex = state.players.findIndex((p) => p.id === playerId);
  if (leavingIndex === -1) return state;

  const leavingPlayer = state.players[leavingIndex];
  const returnedCount = leavingPlayer.hand.length;
  const drawPile =
    returnedCount > 0
      ? shuffleDeck([...state.drawPile, ...leavingPlayer.hand])
      : state.drawPile;
  const players = state.players.filter((p) => p.id !== playerId);

  if (players.length === 0) {
    return {
      ...state,
      players,
      drawPile,
      currentPlayerIndex: 0,
      pendingDrawnCardId: null,
      pendingDrawCount: 0,
      wild4Challenge: null,
    };
  }

  // If only 1 player remains during an active round, they win the match automatically.
  if (
    players.length === 1 &&
    state.phase !== 'round_over' &&
    state.phase !== 'match_over'
  ) {
    const winner = players[0];
    const msg = `${leavingPlayer.name} left — ${returnedCount} card${returnedCount === 1 ? '' : 's'} returned to deck. ${winner.name} wins!`;
    return {
      ...state,
      players,
      drawPile,
      currentPlayerIndex: 0,
      phase: 'match_over',
      pendingDrawnCardId: null,
      pendingDrawCount: 0,
      wild4Challenge: null,
      roundWinnerId: winner.id,
      matchWinnerId: winner.id,
      logs: appendLog(state.logs, makeLog('system', msg, winner.id)),
    };
  }

  let currentPlayerIndex = state.currentPlayerIndex;
  if (leavingIndex === state.currentPlayerIndex) {
    currentPlayerIndex =
      state.direction === 1
        ? leavingIndex % players.length
        : (leavingIndex - 1 + players.length) % players.length;
  } else if (leavingIndex < state.currentPlayerIndex) {
    currentPlayerIndex = state.currentPlayerIndex - 1;
  }

  let phase = state.phase;
  let pendingDrawnCardId = state.pendingDrawnCardId;
  let pendingDrawCount = state.pendingDrawCount;
  let wild4Challenge = state.wild4Challenge;

  if (leavingIndex === state.currentPlayerIndex) {
    pendingDrawnCardId = null;
    if (
      phase === 'drawn_choice' ||
      phase === 'choosing_color' ||
      phase === 'choosing_swap_target'
    ) {
      phase = 'playing';
    }
  }

  if (
    wild4Challenge &&
    (wild4Challenge.targetId === playerId || wild4Challenge.offenderId === playerId)
  ) {
    wild4Challenge = null;
    if (phase === 'wild4_challenge') {
      phase = 'playing';
      pendingDrawCount = 0;
    }
  }

  const msg = `${leavingPlayer.name} left — ${returnedCount} card${returnedCount === 1 ? '' : 's'} returned to deck`;
  return {
    ...state,
    players,
    drawPile,
    currentPlayerIndex,
    phase,
    pendingDrawnCardId,
    pendingDrawCount,
    wild4Challenge,
    logs: appendLog(state.logs, makeLog('system', msg, leavingPlayer.id)),
  };
}

export function sanitizeGameState(
  state: GameState,
  viewerId: string
): SanitizedGameState {
  const { drawPile, players, wild4Challenge, pendingDrawnCardId, ...rest } = state;
  const currentPlayerId = players[state.currentPlayerIndex]?.id;
  return {
    ...rest,
    pendingDrawnCardId: viewerId === currentPlayerId ? pendingDrawnCardId : null,
    wild4Challenge: wild4Challenge
      ? {
          offenderId: wild4Challenge.offenderId,
          targetId: wild4Challenge.targetId,
          previousActiveColor: wild4Challenge.previousActiveColor,
        }
      : null,
    drawPileCount: drawPile.length,
    viewerId,
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      character: p.character,
      isAI: p.isAI,
      aiDifficulty: p.aiDifficulty,
      cardCount: p.hand.length,
      hand: p.id === viewerId ? p.hand : undefined,
      score: p.score,
      calledUno: p.calledUno,
      unoVulnerable: p.unoVulnerable,
      connected: p.connected,
    })),
  };
}
