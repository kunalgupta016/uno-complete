import { DurableObject } from 'cloudflare:workers';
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

export interface Env {
  UNO_ROOM: DurableObjectNamespace<UnoRoomDO>;
  LOBBY_INDEX: DurableObjectNamespace<LobbyIndexDO>;
  CORS_ORIGIN?: string;
}

interface RoomSeat {
  id: string;
  name: string;
  avatar: string;
  character?: CharacterConfig;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  connected: boolean;
  ready: boolean;
}

interface RoomState {
  code: string;
  hostId: string;
  isPublic: boolean;
  seats: RoomSeat[];
  rules: RulesConfig;
  game: GameState | null;
  createdAt: number;
  lastActivityAt: number;
  reconnectDeadlines: Record<string, number>;
  aiDueAt: number | null;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECONNECT_GRACE_MS = 25_000;
const VALID_COLORS = new Set(['red', 'yellow', 'green', 'blue']);
const VALID_DIFFICULTIES = new Set(['casual', 'smart', 'ruthless']);
const VALID_SIGNAL_TYPES = new Set(['offer', 'answer', 'ice']);

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isNonEmptyString(val: unknown, maxLen: number): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

function validateRoomCode(code: unknown): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim().toUpperCase();
  return /^[A-Z0-9]{4,10}$/.test(trimmed) ? trimmed : null;
}

function sanitizeCharacter(raw: unknown): CharacterConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const pick = (v: unknown, fb: string, max = 24) =>
    typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : fb;
  return {
    modelId: pick(raw.modelId, 'maya', 20) as CharacterConfig['modelId'],
    skinTone: pick(raw.skinTone, '#f1c27d', 20),
    hairStyle: pick(raw.hairStyle, 'short', 20) as CharacterConfig['hairStyle'],
    hairColor: pick(raw.hairColor, '#2c1e16', 20),
    outfitStyle: pick(raw.outfitStyle, 'hoodie', 20) as CharacterConfig['outfitStyle'],
    outfitColor: pick(raw.outfitColor, '#dc2626', 20),
    accessory: pick(raw.accessory, 'none', 20) as CharacterConfig['accessory'],
    idleStyle: pick(raw.idleStyle, 'relaxed', 20) as CharacterConfig['idleStyle'],
  };
}

function validateIdentity(payload: unknown) {
  if (!isRecord(payload)) return null;
  if (!isNonEmptyString(payload.playerId, 64)) return null;
  if (!isNonEmptyString(payload.name, 40)) return null;
  const cleanName = payload.name.trim().slice(0, 18);
  if (!cleanName) return null;
  const avatar =
    typeof payload.avatar === 'string' && payload.avatar.trim() && payload.avatar.length <= 24
      ? payload.avatar.trim()
      : 'fox';
  return {
    playerId: payload.playerId.trim(),
    name: cleanName,
    avatar,
    character: sanitizeCharacter(payload.character),
  };
}

function validateRulesPatch(raw: unknown): Partial<RulesConfig> | null {
  if (!isRecord(raw)) return null;
  const patch: Partial<RulesConfig> = {};
  if (typeof raw.allowStacking === 'boolean') patch.allowStacking = raw.allowStacking;
  if (typeof raw.allowStackWild4 === 'boolean') patch.allowStackWild4 = raw.allowStackWild4;
  if (typeof raw.sevenZeroRule === 'boolean') patch.sevenZeroRule = raw.sevenZeroRule;
  if (typeof raw.drawToMatch === 'boolean') patch.drawToMatch = raw.drawToMatch;
  if (typeof raw.allowWild4Challenge === 'boolean') {
    patch.allowWild4Challenge = raw.allowWild4Challenge;
  }
  if (raw.targetScore !== undefined) {
    if (
      typeof raw.targetScore !== 'number' ||
      !Number.isInteger(raw.targetScore) ||
      raw.targetScore < 0 ||
      raw.targetScore > 2000
    ) {
      return null;
    }
    patch.targetScore = raw.targetScore;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

function validateGameAction(raw: unknown) {
  if (!isRecord(raw) || typeof raw.type !== 'string') return null;
  switch (raw.type) {
    case 'play_card': {
      if (!isNonEmptyString(raw.cardId, 64)) return null;
      if (raw.chosenColor !== undefined) {
        if (typeof raw.chosenColor !== 'string' || !VALID_COLORS.has(raw.chosenColor)) return null;
        return {
          type: 'play_card' as const,
          cardId: raw.cardId.trim(),
          chosenColor: raw.chosenColor as CardColor,
        };
      }
      return { type: 'play_card' as const, cardId: raw.cardId.trim() };
    }
    case 'draw_card':
    case 'pass_drawn':
    case 'call_uno':
    case 'next_round':
      return { type: raw.type };
    case 'choose_starting_color':
      if (typeof raw.color !== 'string' || !VALID_COLORS.has(raw.color)) return null;
      return { type: 'choose_starting_color' as const, color: raw.color as CardColor };
    case 'choose_swap_target':
      if (!isNonEmptyString(raw.targetId, 64)) return null;
      return { type: 'choose_swap_target' as const, targetId: raw.targetId.trim() };
    case 'respond_wild4':
      if (typeof raw.challenge !== 'boolean') return null;
      return { type: 'respond_wild4' as const, challenge: raw.challenge };
    case 'catch_uno':
      if (!isNonEmptyString(raw.targetId, 64)) return null;
      return { type: 'catch_uno' as const, targetId: raw.targetId.trim() };
    default:
      return null;
  }
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') || '*';
  const configured = env.CORS_ORIGIN?.trim();
  let allow = '*';
  if (configured && configured !== '*') {
    const allowed = configured.split(',').map((s) => s.trim());
    allow = allowed.includes(origin) ? origin : allowed[0] || '*';
  }
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function jsonRes(req: Request, env: Env, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(req, env) },
  });
}

// ============================================================================
// Global Public Lobby Index Durable Object
// ============================================================================
export class LobbyIndexDO extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const rooms =
      (await this.ctx.storage.get<
        Record<string, { code: string; seatCount: number; updatedAt: number }>
      >('publicRooms')) ?? {};

    const now = Date.now();
    for (const [k, v] of Object.entries(rooms)) {
      if (now - v.updatedAt > 30 * 60 * 1000) delete rooms[k];
    }

    if (url.pathname === '/find-or-reserve' && req.method === 'POST') {
      for (const entry of Object.values(rooms)) {
        if (entry.seatCount < 4) {
          return Response.json({ code: entry.code, created: false });
        }
      }
      let code = '';
      for (let attempt = 0; attempt < 30; attempt++) {
        let candidate = '';
        for (let i = 0; i < 6; i++) {
          candidate += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
        }
        if (!rooms[candidate]) {
          code = candidate;
          break;
        }
      }
      if (!code) code = `U${now.toString(36).toUpperCase().slice(-5)}`;
      rooms[code] = { code, seatCount: 1, updatedAt: now };
      await this.ctx.storage.put('publicRooms', rooms);
      return Response.json({ code, created: true });
    }

    if (url.pathname === '/generate-code' && req.method === 'POST') {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      return Response.json({ code });
    }

    if (url.pathname === '/update' && req.method === 'POST') {
      const body = (await req.json()) as {
        code: string;
        isPublic: boolean;
        started: boolean;
        seatCount: number;
      };
      if (!body.isPublic || body.started || body.seatCount <= 0 || body.seatCount >= 6) {
        delete rooms[body.code];
      } else {
        rooms[body.code] = { code: body.code, seatCount: body.seatCount, updatedAt: now };
      }
      await this.ctx.storage.put('publicRooms', rooms);
      return Response.json({ ok: true });
    }

    return new Response('Not found', { status: 404 });
  }
}

// ============================================================================
// Per-Room Authoritative Durable Object (with WebSocket Hibernation & Alarms)
// ============================================================================
export class UnoRoomDO extends DurableObject<Env> {
  private room: RoomState | null = null;
  private rateBuckets = new Map<string, number[]>();

  private async loadRoom(): Promise<RoomState | null> {
    if (this.room) return this.room;
    this.room = (await this.ctx.storage.get<RoomState>('room')) ?? null;
    return this.room;
  }

  private async saveRoom() {
    if (this.room) {
      await this.ctx.storage.put('room', this.room);
      const indexStub = this.env.LOBBY_INDEX.get(this.env.LOBBY_INDEX.idFromName('global'));
      await indexStub.fetch('https://internal/update', {
        method: 'POST',
        body: JSON.stringify({
          code: this.room.code,
          isPublic: this.room.isPublic,
          started: Boolean(this.room.game),
          seatCount: this.room.seats.length,
        }),
      });
    } else {
      await this.ctx.storage.delete('room');
    }
  }

  private allowRate(key: string, max: number, windowMs: number): boolean {
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (this.rateBuckets.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= max) {
      this.rateBuckets.set(key, recent);
      return false;
    }
    recent.push(now);
    this.rateBuckets.set(key, recent);
    return true;
  }

  private getSanitizedLobby(room: RoomState) {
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

  private async scheduleNextAlarm(room: RoomState) {
    const candidates: number[] = [];
    if (room.aiDueAt) candidates.push(room.aiDueAt);
    for (const ts of Object.values(room.reconnectDeadlines)) {
      candidates.push(ts);
    }
    if (candidates.length > 0) {
      await this.ctx.storage.setAlarm(Math.min(...candidates));
    }
  }

  private scheduleAIIfNeeded(room: RoomState) {
    room.aiDueAt = null;
    if (!room.game) return;
    if (room.game.phase === 'round_over' || room.game.phase === 'match_over') return;
    const current = room.game.players[room.game.currentPlayerIndex];
    if (current && current.isAI) {
      room.aiDueAt = Date.now() + 1500;
    }
  }

  private broadcastRoom(room: RoomState) {
    const lobby = this.getSanitizedLobby(room);
    const lobbyMsg = JSON.stringify({ event: 'lobby_update', data: lobby });
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as { playerId?: string } | null;
      try {
        ws.send(lobbyMsg);
        if (room.game && att?.playerId) {
          const state = sanitizeGameState(room.game, att.playerId);
          ws.send(JSON.stringify({ event: 'game_state', data: state }));
        }
      } catch {
        // Ignore closed socket
      }
    }
  }

  private broadcastEvent(event: string, data: unknown) {
    const msg = JSON.stringify({ event, data });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(msg);
      } catch {
        // Ignore closed socket
      }
    }
  }

  private sendToPlayer(playerId: string, event: string, data: unknown): boolean {
    const msg = JSON.stringify({ event, data });
    let sent = false;
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as { playerId?: string } | null;
      if (att?.playerId === playerId) {
        try {
          ws.send(msg);
          sent = true;
        } catch {
          // Ignore closed socket
        }
      }
    }
    return sent;
  }

  private removeSeat(room: RoomState, seatId: string): boolean {
    delete room.reconnectDeadlines[seatId];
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

    const anyHumanRemaining = room.seats.some(
      (s) => !s.isAI && (s.connected || Boolean(room.reconnectDeadlines[s.id]))
    );
    return anyHumanRemaining;
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === '/init' && req.method === 'POST') {
      const body = (await req.json()) as {
        code: string;
        isPublic: boolean;
        host: { id: string; name: string; avatar: string; character?: CharacterConfig };
      };
      const existing = await this.loadRoom();
      if (!existing) {
        const now = Date.now();
        this.room = {
          code: body.code,
          hostId: body.host.id,
          isPublic: body.isPublic,
          seats: [
            {
              id: body.host.id,
              name: body.host.name,
              avatar: body.host.avatar,
              character: body.host.character,
              isAI: false,
              connected: true,
              ready: true,
            },
          ],
          rules: { ...DEFAULT_OFFICIAL_RULES },
          game: null,
          createdAt: now,
          lastActivityAt: now,
          reconnectDeadlines: {},
          aiDueAt: null,
        };
        await this.saveRoom();
      }
      return Response.json({ ok: true, lobby: this.getSanitizedLobby(this.room!) });
    }

    if (url.pathname === '/ws' && req.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      const playerId = url.searchParams.get('playerId') || '';
      server.serializeAttachment({ playerId });
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, rawMessage: string | ArrayBuffer) {
    if (typeof rawMessage !== 'string') return;
    let parsed: { id?: number; event?: string; payload?: Record<string, unknown> };
    try {
      parsed = JSON.parse(rawMessage);
    } catch {
      return;
    }

    const ackId = parsed.id;
    const event = parsed.event;
    const payload = parsed.payload ?? {};
    const reply = (data: Record<string, unknown>) => {
      if (ackId !== undefined) {
        try {
          ws.send(JSON.stringify({ ackId, data }));
        } catch {
          // Ignore closed socket
        }
      }
    };
    const replyErr = (errorCode: string, error: string) =>
      reply({ ok: false, errorCode, error });

    const room = await this.loadRoom();
    if (!room) {
      replyErr('NOT_FOUND', 'Room not found. Check the code and try again.');
      return;
    }

    const att = (ws.deserializeAttachment() as { playerId?: string } | null) ?? {};

    if (event === 'join_room') {
      const identity = validateIdentity(payload);
      if (!identity) {
        replyErr('INVALID_PAYLOAD', 'Valid player identity and name are required.');
        return;
      }

      const existing = room.seats.find((s) => s.id === identity.playerId);
      if (existing) {
        delete room.reconnectDeadlines[identity.playerId];
        existing.connected = true;
        existing.name = identity.name || existing.name;
        existing.avatar = identity.avatar || existing.avatar;
        if (identity.character) existing.character = identity.character;
        if (room.game) {
          room.game = {
            ...room.game,
            players: room.game.players.map((p) =>
              p.id === identity.playerId ? { ...p, connected: true } : p
            ),
          };
        }
      } else {
        if (room.game) {
          replyErr('JOIN_FAILED', 'Game has already started in this room.');
          return;
        }
        if (room.seats.length >= 6) {
          replyErr('JOIN_FAILED', 'Room is full (max 6 players).');
          return;
        }
        room.seats.push({
          id: identity.playerId,
          name: identity.name,
          avatar: identity.avatar,
          character: identity.character,
          isAI: false,
          connected: true,
          ready: false,
        });
      }

      room.lastActivityAt = Date.now();
      ws.serializeAttachment({ playerId: identity.playerId });
      await this.saveRoom();
      await this.scheduleNextAlarm(room);

      reply({
        ok: true,
        lobby: this.getSanitizedLobby(room),
        gameState: room.game ? sanitizeGameState(room.game, identity.playerId) : null,
      });
      this.broadcastRoom(room);
      return;
    }

    // All other events require a bound seat in this room
    const seat = room.seats.find((s) => s.id === att.playerId && !s.isAI);
    if (!seat) {
      replyErr('UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }

    switch (event) {
      case 'toggle_ready': {
        if (room.game) {
          replyErr('INVALID_STATE', 'Cannot toggle ready after game start.');
          return;
        }
        seat.ready = !seat.ready;
        room.lastActivityAt = Date.now();
        await this.saveRoom();
        reply({ ok: true });
        this.broadcastRoom(room);
        return;
      }

      case 'add_bot': {
        if (room.hostId !== seat.id) {
          replyErr('FORBIDDEN', 'Only the host can add bots.');
          return;
        }
        if (room.game || room.seats.length >= 6) {
          replyErr('INVALID_STATE', 'Cannot add bot to this room.');
          return;
        }
        const diff =
          typeof payload.difficulty === 'string' && VALID_DIFFICULTIES.has(payload.difficulty)
            ? (payload.difficulty as AIDifficulty)
            : 'smart';
        const botNum = room.seats.filter((s) => s.isAI).length + 1;
        const avatars = ['robot', 'owl', 'fox', 'cat', 'dragon', 'panda'];
        room.seats.push({
          id: `bot_${Date.now()}_${botNum}`,
          name: `Bot ${botNum}`,
          avatar: avatars[botNum % avatars.length],
          isAI: true,
          aiDifficulty: diff,
          connected: true,
          ready: true,
        });
        room.lastActivityAt = Date.now();
        await this.saveRoom();
        reply({ ok: true });
        this.broadcastRoom(room);
        return;
      }

      case 'remove_seat': {
        if (room.hostId !== seat.id) {
          replyErr('FORBIDDEN', 'Only the host can remove players.');
          return;
        }
        const targetId = typeof payload.targetId === 'string' ? payload.targetId.trim() : '';
        if (!targetId || targetId === room.hostId || room.game) {
          replyErr('INVALID_STATE', 'Cannot remove that seat.');
          return;
        }
        room.seats = room.seats.filter((s) => s.id !== targetId);
        room.lastActivityAt = Date.now();
        await this.saveRoom();
        reply({ ok: true });
        this.broadcastRoom(room);
        return;
      }

      case 'update_rules': {
        if (room.hostId !== seat.id) {
          replyErr('FORBIDDEN', 'Only the host can update rules.');
          return;
        }
        if (room.game) {
          replyErr('INVALID_STATE', 'Cannot update rules after match start.');
          return;
        }
        const patch = validateRulesPatch(payload.rules);
        if (!patch) {
          replyErr('INVALID_PAYLOAD', 'Invalid rules payload.');
          return;
        }
        room.rules = { ...room.rules, ...patch };
        room.lastActivityAt = Date.now();
        await this.saveRoom();
        reply({ ok: true });
        this.broadcastRoom(room);
        return;
      }

      case 'start_game':
      case 'rematch': {
        if (room.hostId !== seat.id) {
          replyErr('FORBIDDEN', `Only the host can ${event === 'rematch' ? 'rematch' : 'start'}.`);
          return;
        }
        if (room.seats.length < 2) {
          replyErr('INVALID_STATE', 'Need at least 2 players to start.');
          return;
        }
        const setups: PlayerSetup[] = room.seats.map((s) => ({
          id: s.id,
          name: s.name,
          avatar: s.avatar,
          character: s.character,
          isAI: s.isAI,
          aiDifficulty: s.aiDifficulty,
        }));
        room.game = createGameState(room.code, 'online', setups, room.rules);
        room.lastActivityAt = Date.now();
        this.scheduleAIIfNeeded(room);
        await this.saveRoom();
        await this.scheduleNextAlarm(room);
        reply({ ok: true });
        this.broadcastRoom(room);
        return;
      }

      case 'game_action': {
        if (!this.allowRate(`${seat.id}:action`, 20, 5000)) {
          replyErr('RATE_LIMITED', 'Action rate limit exceeded.');
          return;
        }
        if (!room.game) {
          replyErr('INVALID_STATE', 'No active game in this room.');
          return;
        }
        const action = validateGameAction(payload.action);
        if (!action) {
          replyErr('INVALID_PAYLOAD', 'Malformed game action.');
          return;
        }
        let next = room.game;
        switch (action.type) {
          case 'play_card':
            next = playCard(next, seat.id, action.cardId, action.chosenColor);
            break;
          case 'draw_card':
            next = drawTurnCard(next, seat.id);
            break;
          case 'pass_drawn':
            next = passDrawnTurn(next, seat.id);
            break;
          case 'choose_starting_color':
            next = chooseStartingColor(next, seat.id, action.color);
            break;
          case 'choose_swap_target':
            next = chooseSwapTarget(next, seat.id, action.targetId);
            break;
          case 'respond_wild4':
            next = respondWild4Challenge(next, seat.id, action.challenge);
            break;
          case 'call_uno':
            next = callUno(next, seat.id);
            break;
          case 'catch_uno':
            next = catchUno(next, seat.id, action.targetId);
            break;
          case 'next_round':
            if (room.hostId === seat.id && next.phase === 'round_over') {
              next = startNewRound(next);
            }
            break;
        }
        room.game = next;
        room.lastActivityAt = Date.now();
        this.scheduleAIIfNeeded(room);
        await this.saveRoom();
        await this.scheduleNextAlarm(room);
        reply({ ok: true });
        this.broadcastRoom(room);
        return;
      }

      case 'send_emote': {
        if (!this.allowRate(`${seat.id}:emote`, 6, 5000)) {
          replyErr('RATE_LIMITED', 'Too many emotes.');
          return;
        }
        if (!isNonEmptyString(payload.emote, 16)) {
          replyErr('INVALID_PAYLOAD', 'Invalid emote.');
          return;
        }
        this.broadcastEvent('emote_event', {
          playerId: seat.id,
          emote: payload.emote.trim(),
          id: Date.now(),
        });
        reply({ ok: true });
        return;
      }

      case 'send_chat': {
        if (!this.allowRate(`${seat.id}:chat`, 5, 5000)) {
          replyErr('RATE_LIMITED', 'Slow down on chat messages.');
          return;
        }
        if (typeof payload.text !== 'string') {
          replyErr('INVALID_PAYLOAD', 'Message is required.');
          return;
        }
        const trimmed = payload.text.trim();
        if (!trimmed || trimmed.length > 140) {
          replyErr('INVALID_PAYLOAD', 'Message must be 1–140 characters.');
          return;
        }
        this.broadcastEvent('chat_message', {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          playerId: seat.id,
          playerName: seat.name,
          text: trimmed,
          isQuick: Boolean(payload.isQuick),
          timestamp: Date.now(),
        });
        reply({ ok: true });
        return;
      }

      case 'voice_signal': {
        if (!this.allowRate(`${seat.id}:voice`, 40, 5000)) {
          replyErr('RATE_LIMITED', 'Voice signaling rate limit exceeded.');
          return;
        }
        if (
          !isNonEmptyString(payload.targetId, 64) ||
          !isRecord(payload.signal) ||
          typeof payload.signal.type !== 'string' ||
          !VALID_SIGNAL_TYPES.has(payload.signal.type)
        ) {
          replyErr('INVALID_PAYLOAD', 'Invalid voice signal payload.');
          return;
        }
        if (JSON.stringify(payload.signal).length > 16384) {
          replyErr('INVALID_PAYLOAD', 'Voice signal too large.');
          return;
        }
        const sent = this.sendToPlayer(payload.targetId.trim(), 'voice_signal', {
          fromId: seat.id,
          signal: payload.signal,
        });
        if (!sent) {
          replyErr('NOT_FOUND', 'Target player is not connected.');
          return;
        }
        reply({ ok: true });
        return;
      }

      case 'voice_status': {
        if (!this.allowRate(`${seat.id}:voice_status`, 10, 5000)) {
          replyErr('RATE_LIMITED', 'Too many voice status updates.');
          return;
        }
        this.broadcastEvent('voice_status', {
          playerId: seat.id,
          active: Boolean(payload.active),
          muted: Boolean(payload.muted),
        });
        reply({ ok: true });
        return;
      }

      case 'leave_room': {
        const keepRoom = this.removeSeat(room, seat.id);
        if (!keepRoom) {
          this.room = null;
          await this.saveRoom();
        } else {
          this.scheduleAIIfNeeded(room);
          await this.saveRoom();
          await this.scheduleNextAlarm(room);
          this.broadcastRoom(room);
        }
        ws.serializeAttachment({ playerId: '' });
        reply({ ok: true });
        try {
          ws.close(1000, 'Left room');
        } catch {
          // Ignore
        }
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket) {
    const att = ws.deserializeAttachment() as { playerId?: string } | null;
    const playerId = att?.playerId;
    if (!playerId) return;

    const room = await this.loadRoom();
    if (!room) return;
    const seat = room.seats.find((s) => s.id === playerId && !s.isAI);
    if (!seat) return;

    // Check if another active socket already replaced this one
    const stillHasSocket = this.ctx.getWebSockets().some((other) => {
      if (other === ws) return false;
      const otherAtt = other.deserializeAttachment() as { playerId?: string } | null;
      return otherAtt?.playerId === playerId;
    });
    if (stillHasSocket) return;

    seat.connected = false;
    room.lastActivityAt = Date.now();
    if (room.game) {
      room.game = {
        ...room.game,
        players: room.game.players.map((p) =>
          p.id === playerId ? { ...p, connected: false } : p
        ),
      };
    }

    const anyHumanConnected = room.seats.some((s) => !s.isAI && s.connected);
    if (!anyHumanConnected && !room.game) {
      this.room = null;
      await this.saveRoom();
      return;
    }

    room.reconnectDeadlines[playerId] = Date.now() + RECONNECT_GRACE_MS;
    await this.saveRoom();
    await this.scheduleNextAlarm(room);
    this.broadcastRoom(room);
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    const room = await this.loadRoom();
    if (!room) return;

    const now = Date.now();
    let changed = false;

    // 1. Expire disconnected seats past grace deadline
    for (const [pid, deadline] of Object.entries(room.reconnectDeadlines)) {
      if (now >= deadline) {
        delete room.reconnectDeadlines[pid];
        const seat = room.seats.find((s) => s.id === pid && !s.connected);
        if (seat) {
          const keep = this.removeSeat(room, pid);
          changed = true;
          if (!keep) {
            this.room = null;
            await this.saveRoom();
            return;
          }
        }
      }
    }

    // 2. Step AI if due
    if (room.aiDueAt && now >= room.aiDueAt && room.game) {
      room.aiDueAt = null;
      const cur = room.game.players[room.game.currentPlayerIndex];
      if (cur && cur.isAI) {
        room.game = performAITurn(room.game);
        room.lastActivityAt = now;
        this.scheduleAIIfNeeded(room);
        changed = true;
      }
    }

    if (changed) {
      await this.saveRoom();
      this.broadcastRoom(room);
    }
    await this.scheduleNextAlarm(room);
  }
}

// ============================================================================
// Worker Entrypoint
// ============================================================================
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req, env) });
    }

    const url = new URL(req.url);

    if (url.pathname === '/health') {
      return jsonRes(req, env, {
        ok: true,
        service: 'kunaluno-cloudflare-worker',
      });
    }

    if (url.pathname === '/api/create_room' && req.method === 'POST') {
      const body = await req.json().catch(() => null);
      const identity = validateIdentity(body);
      if (!identity) {
        return jsonRes(
          req,
          env,
          { ok: false, errorCode: 'INVALID_PAYLOAD', error: 'Valid identity and name required.' },
          400
        );
      }
      const isPublic = Boolean(isRecord(body) && body.isPublic);
      const indexStub = env.LOBBY_INDEX.get(env.LOBBY_INDEX.idFromName('global'));
      const codeRes = await indexStub.fetch('https://internal/generate-code', { method: 'POST' });
      const { code } = (await codeRes.json()) as { code: string };

      const roomStub = env.UNO_ROOM.get(env.UNO_ROOM.idFromName(code));
      const initRes = await roomStub.fetch('https://internal/init', {
        method: 'POST',
        body: JSON.stringify({
          code,
          isPublic,
          host: {
            id: identity.playerId,
            name: identity.name,
            avatar: identity.avatar,
            character: identity.character,
          },
        }),
      });
      const initData = (await initRes.json()) as Record<string, unknown>;
      return jsonRes(req, env, { ...initData, code });
    }

    if (url.pathname === '/api/find_public_match' && req.method === 'POST') {
      const body = await req.json().catch(() => null);
      const identity = validateIdentity(body);
      if (!identity) {
        return jsonRes(
          req,
          env,
          { ok: false, errorCode: 'INVALID_PAYLOAD', error: 'Valid identity and name required.' },
          400
        );
      }
      const indexStub = env.LOBBY_INDEX.get(env.LOBBY_INDEX.idFromName('global'));
      const matchRes = await indexStub.fetch('https://internal/find-or-reserve', {
        method: 'POST',
      });
      const { code } = (await matchRes.json()) as { code: string };

      const roomStub = env.UNO_ROOM.get(env.UNO_ROOM.idFromName(code));
      await roomStub.fetch('https://internal/init', {
        method: 'POST',
        body: JSON.stringify({
          code,
          isPublic: true,
          host: {
            id: identity.playerId,
            name: identity.name,
            avatar: identity.avatar,
            character: identity.character,
          },
        }),
      });
      return jsonRes(req, env, { ok: true, code });
    }

    if (url.pathname === '/ws') {
      const code = validateRoomCode(url.searchParams.get('code'));
      if (!code) {
        return new Response('Missing or invalid room code', { status: 400 });
      }
      const roomStub = env.UNO_ROOM.get(env.UNO_ROOM.idFromName(code));
      return roomStub.fetch(req);
    }

    return jsonRes(req, env, { ok: false, error: 'Not found' }, 404);
  },
};
