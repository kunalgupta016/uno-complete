import {
  AIDifficulty,
  callUno,
  CardColor,
  catchUno,
  CharacterConfig,
  chooseStartingColor,
  chooseSwapTarget,
  createGameState,
  DEFAULT_OFFICIAL_RULES,
  drawTurnCard,
  GameState,
  passDrawnTurn,
  performAITurn,
  playCard,
  PlayerSetup,
  removePlayerFromGame,
  respondWild4Challenge,
  RulesConfig,
  sanitizeGameState,
  startNewRound,
} from '@uno/shared';

export interface RoomSeat {
  id: string;
  name: string;
  avatar: string;
  character?: CharacterConfig;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  socketId: string | null;
  connected: boolean;
  ready: boolean;
}

export interface Room {
  code: string;
  hostId: string;
  isPublic: boolean;
  seats: RoomSeat[];
  rules: RulesConfig;
  game: GameState | null;
  aiTimer: NodeJS.Timeout | null;
  reconnectTimers: Map<string, NodeJS.Timeout>;
  createdAt: number;
  lastActivityAt: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Map<string, Room>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `U${Date.now().toString(36).toUpperCase().slice(-5)}`;
}

export class RoomManager {
  private rooms = new Map<string, Room>();
  private readonly reconnectGraceMs: number;
  private readonly roomIdleTtlMs: number;

  constructor(opts?: { reconnectGraceMs?: number; roomIdleTtlMs?: number }) {
    this.reconnectGraceMs = opts?.reconnectGraceMs ?? 25_000;
    this.roomIdleTtlMs = opts?.roomIdleTtlMs ?? 30 * 60 * 1000;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  private clearReconnectTimer(room: Room, playerId: string) {
    const timer = room.reconnectTimers.get(playerId);
    if (timer) {
      clearTimeout(timer);
      room.reconnectTimers.delete(playerId);
    }
  }

  private destroyRoom(room: Room) {
    if (room.aiTimer) {
      clearTimeout(room.aiTimer);
      room.aiTimer = null;
    }
    for (const timer of room.reconnectTimers.values()) {
      clearTimeout(timer);
    }
    room.reconnectTimers.clear();
    this.rooms.delete(room.code);
  }

  clearAllTimers() {
    for (const room of this.rooms.values()) {
      if (room.aiTimer) {
        clearTimeout(room.aiTimer);
        room.aiTimer = null;
      }
      for (const timer of room.reconnectTimers.values()) {
        clearTimeout(timer);
      }
      room.reconnectTimers.clear();
    }
  }

  createRoom(
    host: { id: string; name: string; avatar: string; character?: CharacterConfig; socketId: string },
    isPublic = false
  ): Room {
    const code = generateRoomCode(this.rooms);
    const now = Date.now();
    const room: Room = {
      code,
      hostId: host.id,
      isPublic,
      seats: [
        {
          id: host.id,
          name: host.name,
          avatar: host.avatar,
          character: host.character,
          isAI: false,
          socketId: host.socketId,
          connected: true,
          ready: true,
        },
      ],
      rules: { ...DEFAULT_OFFICIAL_RULES },
      game: null,
      aiTimer: null,
      reconnectTimers: new Map(),
      createdAt: now,
      lastActivityAt: now,
    };
    this.rooms.set(code, room);
    return room;
  }

  findOrCreatePublicRoom(player: {
    id: string;
    name: string;
    avatar: string;
    character?: CharacterConfig;
    socketId: string;
  }): Room {
    for (const room of this.rooms.values()) {
      if (room.isPublic && !room.game && room.seats.length < 4) {
        const res = this.joinRoom(room.code, player);
        if (res.room) return res.room;
      }
    }
    return this.createRoom(player, true);
  }

  joinRoom(
    code: string,
    player: { id: string; name: string; avatar: string; character?: CharacterConfig; socketId: string }
  ): { room?: Room; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { error: 'Room not found. Check the code and try again.' };

    // Reconnect if player already has a seat
    const existingSeat = room.seats.find((s) => s.id === player.id);
    if (existingSeat) {
      this.clearReconnectTimer(room, player.id);
      existingSeat.socketId = player.socketId;
      existingSeat.connected = true;
      existingSeat.name = player.name || existingSeat.name;
      existingSeat.avatar = player.avatar || existingSeat.avatar;
      if (player.character) existingSeat.character = player.character;
      room.lastActivityAt = Date.now();
      if (room.game) {
        room.game = {
          ...room.game,
          players: room.game.players.map((p) =>
            p.id === player.id ? { ...p, connected: true } : p
          ),
        };
      }
      return { room };
    }

    if (room.game) {
      return { error: 'Game has already started in this room.' };
    }

    if (room.seats.length >= 6) {
      return { error: 'Room is full (max 6 players).' };
    }

    room.lastActivityAt = Date.now();

    room.seats.push({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      character: player.character,
      isAI: false,
      socketId: player.socketId,
      connected: true,
      ready: false,
    });
    return { room };
  }

  toggleReady(code: string, playerId: string): Room | null {
    const room = this.getRoom(code);
    if (!room || room.game) return null;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat) return null;
    seat.ready = !seat.ready;
    return room;
  }

  rematch(code: string, requesterId: string): Room | null {
    const room = this.getRoom(code);
    if (!room || room.hostId !== requesterId) return null;
    const setups: PlayerSetup[] = room.seats.map((s) => ({
      id: s.id,
      name: s.name,
      avatar: s.avatar,
      character: s.character,
      isAI: s.isAI,
      aiDifficulty: s.aiDifficulty,
    }));
    room.game = createGameState(room.code, 'online', setups, room.rules);
    return room;
  }

  addBot(code: string, requesterId: string, difficulty: AIDifficulty = 'smart'): Room | null {
    const room = this.getRoom(code);
    if (!room || room.hostId !== requesterId || room.game || room.seats.length >= 6) {
      return null;
    }
    const botNum = room.seats.filter((s) => s.isAI).length + 1;
    const avatars = ['robot', 'owl', 'fox', 'cat', 'dragon', 'panda'];
    room.seats.push({
      id: `bot_${Date.now()}_${botNum}`,
      name: `Bot ${botNum}`,
      avatar: avatars[botNum % avatars.length],
      isAI: true,
      aiDifficulty: difficulty,
      socketId: null,
      connected: true,
      ready: true,
    });
    return room;
  }

  removeSeat(code: string, requesterId: string, targetId: string): Room | null {
    const room = this.getRoom(code);
    if (!room || room.hostId !== requesterId || room.game) return null;
    if (targetId === room.hostId) return null;
    room.seats = room.seats.filter((s) => s.id !== targetId);
    return room;
  }

  updateRules(code: string, requesterId: string, rules: Partial<RulesConfig>): Room | null {
    const room = this.getRoom(code);
    if (!room || room.hostId !== requesterId || room.game) return null;
    room.rules = { ...room.rules, ...rules };
    return room;
  }

  startGame(code: string, requesterId: string): { room?: Room; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { error: 'Room not found.' };
    if (room.hostId !== requesterId) return { error: 'Only the host can start.' };
    if (room.seats.length < 2) return { error: 'Need at least 2 players to start.' };

    const setups: PlayerSetup[] = room.seats.map((s) => ({
      id: s.id,
      name: s.name,
      avatar: s.avatar,
      character: s.character,
      isAI: s.isAI,
      aiDifficulty: s.aiDifficulty,
    }));

    room.game = createGameState(room.code, 'online', setups, room.rules);
    return { room };
  }

  private removeSeatFromRoom(room: Room, seatId: string): Room | null {
    this.clearReconnectTimer(room, seatId);
    room.seats = room.seats.filter((s) => s.id !== seatId);
    room.lastActivityAt = Date.now();

    if (room.hostId === seatId) {
      const nextHost =
        room.seats.find((s) => !s.isAI && s.connected) ??
        room.seats.find((s) => !s.isAI) ??
        room.seats[0];
      if (nextHost) room.hostId = nextHost.id;
    }

    if (room.game) {
      room.game = removePlayerFromGame(room.game, seatId);
    }

    const anyHumanRemaining = room.seats.some((s) => !s.isAI && (s.connected || room.reconnectTimers.has(s.id)));
    if (!anyHumanRemaining) {
      this.destroyRoom(room);
      return null;
    }
    return room;
  }

  leaveRoom(code: string, playerId: string): Room | null {
    const room = this.getRoom(code);
    if (!room) return null;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat) return null;
    return this.removeSeatFromRoom(room, seat.id);
  }

  handleDisconnect(
    socketId: string,
    onGraceExpired?: (room: Room | null, roomCode: string, playerId: string) => void
  ): { room: Room | null; roomCode: string; playerId: string } | null {
    for (const room of this.rooms.values()) {
      const seat = room.seats.find((s) => s.socketId === socketId);
      if (!seat) continue;

      seat.connected = false;
      seat.socketId = null;
      room.lastActivityAt = Date.now();

      if (room.game) {
        room.game = {
          ...room.game,
          players: room.game.players.map((p) =>
            p.id === seat.id ? { ...p, connected: false } : p
          ),
        };
      }

      // If no humans are left in a lobby (not started), remove room immediately
      const anyHumanConnected = room.seats.some((s) => !s.isAI && s.connected);
      if (!anyHumanConnected && !room.game) {
        const code = room.code;
        this.destroyRoom(room);
        return { room: null, roomCode: code, playerId: seat.id };
      }

      // Start reconnect grace period; on expiry, remove player and return cards to drawPile
      this.clearReconnectTimer(room, seat.id);
      const roomCode = room.code;
      const seatId = seat.id;
      const timer = setTimeout(() => {
        room.reconnectTimers.delete(seatId);
        const currentRoom = this.getRoom(roomCode);
        if (!currentRoom) return;
        const stillDisconnected = currentRoom.seats.find(
          (s) => s.id === seatId && !s.connected
        );
        if (!stillDisconnected) return;
        const updated = this.removeSeatFromRoom(currentRoom, seatId);
        onGraceExpired?.(updated, roomCode, seatId);
      }, this.reconnectGraceMs);

      room.reconnectTimers.set(seatId, timer);
      return { room, roomCode, playerId: seatId };
    }
    return null;
  }

  expireAbandonedRooms(now = Date.now()): string[] {
    const expired: string[] = [];
    for (const room of this.rooms.values()) {
      const anyHumanActive = room.seats.some(
        (s) => !s.isAI && (s.connected || room.reconnectTimers.has(s.id))
      );
      if (!anyHumanActive || now - room.lastActivityAt > this.roomIdleTtlMs) {
        expired.push(room.code);
        this.destroyRoom(room);
      }
    }
    return expired;
  }

  applyAction(
    code: string,
    playerId: string,
    action:
      | { type: 'play_card'; cardId: string; chosenColor?: CardColor }
      | { type: 'draw_card' }
      | { type: 'pass_drawn' }
      | { type: 'choose_starting_color'; color: CardColor }
      | { type: 'choose_swap_target'; targetId: string }
      | { type: 'respond_wild4'; challenge: boolean }
      | { type: 'call_uno' }
      | { type: 'catch_uno'; targetId: string }
      | { type: 'next_round' }
  ): Room | null {
    const room = this.getRoom(code);
    if (!room || !room.game) return null;

    let next = room.game;
    switch (action.type) {
      case 'play_card':
        next = playCard(next, playerId, action.cardId, action.chosenColor);
        break;
      case 'draw_card':
        next = drawTurnCard(next, playerId);
        break;
      case 'pass_drawn':
        next = passDrawnTurn(next, playerId);
        break;
      case 'choose_starting_color':
        next = chooseStartingColor(next, playerId, action.color);
        break;
      case 'choose_swap_target':
        next = chooseSwapTarget(next, playerId, action.targetId);
        break;
      case 'respond_wild4':
        next = respondWild4Challenge(next, playerId, action.challenge);
        break;
      case 'call_uno':
        next = callUno(next, playerId);
        break;
      case 'catch_uno':
        next = catchUno(next, playerId, action.targetId);
        break;
      case 'next_round':
        if (room.hostId === playerId && next.phase === 'round_over') {
          next = startNewRound(next);
        }
        break;
    }

    room.game = next;
    room.lastActivityAt = Date.now();
    return room;
  }

  stepAI(code: string): Room | null {
    const room = this.getRoom(code);
    if (!room || !room.game) return null;
    const cur = room.game.players[room.game.currentPlayerIndex];
    if (!cur || !cur.isAI) return null;
    room.game = performAITurn(room.game);
    return room;
  }

  getSanitizedLobby(room: Room) {
    return {
      code: room.code,
      hostId: room.hostId,
      isPublic: room.isPublic,
      rules: room.rules,
      started: Boolean(room.game),
      seats: room.seats.map((s) => ({
        id: s.id,
        name: s.name,
        avatar: s.avatar,
        character: s.character,
        isAI: s.isAI,
        aiDifficulty: s.aiDifficulty,
        connected: s.connected,
        ready: s.ready,
      })),
    };
  }

  getSanitizedStateFor(room: Room, viewerId: string) {
    if (!room.game) return null;
    return sanitizeGameState(room.game, viewerId);
  }
}
