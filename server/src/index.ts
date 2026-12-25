import cors from 'cors';
import express from 'express';
import http from 'http';
import { Server, Socket } from 'socket.io';
import { Room, RoomManager, RoomSeat } from './roomManager.js';
import {
  SlidingWindowRateLimiter,
  validateChatPayload,
  validateDifficulty,
  validateEmotePayload,
  validateGameAction,
  validatePlayerIdentity,
  validateRoomCode,
  validateRulesPatch,
  validateVoiceSignalPayload,
} from './validation.js';

const PORT = Number(process.env.PORT || 3001);
const RECONNECT_GRACE_MS = Number(process.env.RECONNECT_GRACE_MS || 25_000);
const ROOM_IDLE_TTL_MS = Number(process.env.ROOM_IDLE_TTL_MS || 30 * 60 * 1000);

function parseAllowedOrigins(): string[] | '*' {
  const raw = process.env.CORS_ORIGIN?.trim();
  if (!raw) {
    return [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4173',
      'http://127.0.0.1:4173',
    ];
  }
  if (raw === '*') return '*';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const ALLOWED_ORIGINS = parseAllowedOrigins();

function logInfo(event: string, meta?: Record<string, unknown>) {
  const payload = meta ? ` ${JSON.stringify(meta)}` : '';
  console.log(`[UNO-SERVER] ${event}${payload}`);
}

type AckFn = (res: Record<string, unknown>) => void;

function ackError(cb: unknown, errorCode: string, message: string) {
  if (typeof cb === 'function') {
    (cb as AckFn)({ ok: false, errorCode, error: message });
  }
}

function ackOk(cb: unknown, data: Record<string, unknown> = {}) {
  if (typeof cb === 'function') {
    (cb as AckFn)({ ok: true, ...data });
  }
}

const app = express();
app.use(
  cors({
    origin: ALLOWED_ORIGINS === '*' ? '*' : ALLOWED_ORIGINS,
  })
);
app.use(express.json());

const manager = new RoomManager({
  reconnectGraceMs: RECONNECT_GRACE_MS,
  roomIdleTtlMs: ROOM_IDLE_TTL_MS,
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'uno-multiplayer-server',
    rooms: manager.getRoomCount(),
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGINS === '*' ? '*' : ALLOWED_ORIGINS,
    methods: ['GET', 'POST'],
  },
});

// Authoritative binding: socket.id -> { roomCode, playerId }
const socketBindings = new Map<string, { roomCode: string; playerId: string }>();
const rateLimiter = new SlidingWindowRateLimiter();

function bindSocket(socket: Socket, roomCode: string, playerId: string) {
  const prev = socketBindings.get(socket.id);
  if (prev && prev.roomCode !== roomCode) {
    socket.leave(prev.roomCode);
  }
  socketBindings.set(socket.id, { roomCode, playerId });
  socket.join(roomCode);
}

function authorizeSocket(
  socketId: string,
  rawCode?: unknown
): { room: Room; seat: RoomSeat; binding: { roomCode: string; playerId: string } } | null {
  const binding = socketBindings.get(socketId);
  if (!binding) return null;
  if (rawCode !== undefined) {
    const validCode = validateRoomCode(rawCode);
    if (!validCode || validCode !== binding.roomCode) return null;
  }
  const room = manager.getRoom(binding.roomCode);
  if (!room) return null;
  const seat = room.seats.find(
    (s) => s.id === binding.playerId && s.socketId === socketId && !s.isAI
  );
  if (!seat) return null;
  return { room, seat, binding };
}

function broadcastRoom(room: Room) {
  const lobby = manager.getSanitizedLobby(room);
  io.to(room.code).emit('lobby_update', lobby);

  if (room.game) {
    for (const seat of room.seats) {
      if (!seat.isAI && seat.socketId) {
        const state = manager.getSanitizedStateFor(room, seat.id);
        io.to(seat.socketId).emit('game_state', state);
      }
    }
    scheduleAIIfNeeded(room);
  }
}

function scheduleAIIfNeeded(room: Room) {
  if (room.aiTimer) {
    clearTimeout(room.aiTimer);
    room.aiTimer = null;
  }
  if (!room.game) return;
  if (room.game.phase === 'round_over' || room.game.phase === 'match_over') return;

  const current = room.game.players[room.game.currentPlayerIndex];
  if (current && current.isAI) {
    room.aiTimer = setTimeout(() => {
      const updated = manager.stepAI(room.code);
      if (updated) {
        broadcastRoom(updated);
      }
    }, 1500);
  }
}

io.on('connection', (socket) => {
  socket.on('create_room', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:join`, 10, 10_000)) {
      ackError(cb, 'RATE_LIMITED', 'Too many room requests. Please wait a moment.');
      return;
    }
    const identity = validatePlayerIdentity(payload);
    if (!identity) {
      ackError(cb, 'INVALID_PAYLOAD', 'Valid player identity and name are required.');
      return;
    }
    const isPublic = Boolean((payload as Record<string, unknown>)?.isPublic);
    const room = manager.createRoom(
      {
        id: identity.playerId,
        name: identity.name,
        avatar: identity.avatar,
        character: identity.character,
        socketId: socket.id,
      },
      isPublic
    );
    bindSocket(socket, room.code, identity.playerId);
    logInfo('room_created', { code: room.code, hostId: identity.playerId, isPublic });
    ackOk(cb, { lobby: manager.getSanitizedLobby(room) });
    broadcastRoom(room);
  });

  socket.on('find_public_match', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:join`, 10, 10_000)) {
      ackError(cb, 'RATE_LIMITED', 'Too many matchmaking requests. Please wait.');
      return;
    }
    const identity = validatePlayerIdentity(payload);
    if (!identity) {
      ackError(cb, 'INVALID_PAYLOAD', 'Valid player identity and name are required.');
      return;
    }
    const room = manager.findOrCreatePublicRoom({
      id: identity.playerId,
      name: identity.name,
      avatar: identity.avatar,
      character: identity.character,
      socketId: socket.id,
    });
    bindSocket(socket, room.code, identity.playerId);
    logInfo('public_match_joined', { code: room.code, playerId: identity.playerId });
    ackOk(cb, { lobby: manager.getSanitizedLobby(room) });
    broadcastRoom(room);
  });

  socket.on('join_room', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:join`, 10, 10_000)) {
      ackError(cb, 'RATE_LIMITED', 'Too many join attempts. Please wait.');
      return;
    }
    const code = validateRoomCode((payload as Record<string, unknown>)?.code);
    const identity = validatePlayerIdentity(payload);
    if (!code || !identity) {
      ackError(cb, 'INVALID_PAYLOAD', 'Valid room code and player name are required.');
      return;
    }

    const res = manager.joinRoom(code, {
      id: identity.playerId,
      name: identity.name,
      avatar: identity.avatar,
      character: identity.character,
      socketId: socket.id,
    });
    if (res.error || !res.room) {
      ackError(cb, 'JOIN_FAILED', res.error || 'Could not join room.');
      return;
    }

    bindSocket(socket, res.room.code, identity.playerId);
    logInfo('room_joined', {
      code: res.room.code,
      playerId: identity.playerId,
      reconnected: Boolean(res.room.game),
    });
    ackOk(cb, {
      lobby: manager.getSanitizedLobby(res.room),
      gameState: manager.getSanitizedStateFor(res.room, identity.playerId),
    });
    broadcastRoom(res.room);
  });

  socket.on('toggle_ready', (payload, cb) => {
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    const room = manager.toggleReady(auth.room.code, auth.seat.id);
    if (!room) {
      ackError(cb, 'INVALID_STATE', 'Cannot toggle ready state right now.');
      return;
    }
    ackOk(cb);
    broadcastRoom(room);
  });

  socket.on('rematch', (payload, cb) => {
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    if (auth.room.hostId !== auth.seat.id) {
      ackError(cb, 'FORBIDDEN', 'Only the host can start a rematch.');
      return;
    }
    const room = manager.rematch(auth.room.code, auth.seat.id);
    if (!room) {
      ackError(cb, 'INVALID_STATE', 'Unable to start rematch.');
      return;
    }
    logInfo('rematch_started', { code: room.code, hostId: auth.seat.id });
    ackOk(cb);
    broadcastRoom(room);
  });

  socket.on('add_bot', (payload, cb) => {
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    if (auth.room.hostId !== auth.seat.id) {
      ackError(cb, 'FORBIDDEN', 'Only the host can add bots.');
      return;
    }
    const difficulty = validateDifficulty(payload?.difficulty);
    const room = manager.addBot(auth.room.code, auth.seat.id, difficulty);
    if (!room) {
      ackError(cb, 'INVALID_STATE', 'Cannot add bot to this room.');
      return;
    }
    ackOk(cb);
    broadcastRoom(room);
  });

  socket.on('remove_seat', (payload, cb) => {
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    if (auth.room.hostId !== auth.seat.id) {
      ackError(cb, 'FORBIDDEN', 'Only the host can remove players.');
      return;
    }
    const targetId = typeof payload?.targetId === 'string' ? payload.targetId.trim() : '';
    if (!targetId) {
      ackError(cb, 'INVALID_PAYLOAD', 'Valid targetId is required.');
      return;
    }
    const room = manager.removeSeat(auth.room.code, auth.seat.id, targetId);
    if (!room) {
      ackError(cb, 'INVALID_STATE', 'Cannot remove that seat.');
      return;
    }
    ackOk(cb);
    broadcastRoom(room);
  });

  socket.on('update_rules', (payload, cb) => {
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    if (auth.room.hostId !== auth.seat.id) {
      ackError(cb, 'FORBIDDEN', 'Only the host can update rules.');
      return;
    }
    const patch = validateRulesPatch(payload?.rules);
    if (!patch) {
      ackError(cb, 'INVALID_PAYLOAD', 'Invalid rules payload.');
      return;
    }
    const room = manager.updateRules(auth.room.code, auth.seat.id, patch);
    if (!room) {
      ackError(cb, 'INVALID_STATE', 'Cannot update rules after match start.');
      return;
    }
    ackOk(cb);
    broadcastRoom(room);
  });

  socket.on('start_game', (payload, cb) => {
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    if (auth.room.hostId !== auth.seat.id) {
      ackError(cb, 'FORBIDDEN', 'Only the host can start the game.');
      return;
    }
    const res = manager.startGame(auth.room.code, auth.seat.id);
    if (res.error || !res.room) {
      ackError(cb, 'INVALID_STATE', res.error || 'Cannot start game.');
      return;
    }
    logInfo('game_started', { code: res.room.code, seats: res.room.seats.length });
    ackOk(cb);
    broadcastRoom(res.room);
  });

  socket.on('game_action', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:action`, 20, 5_000)) {
      ackError(cb, 'RATE_LIMITED', 'Action rate limit exceeded.');
      return;
    }
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    const action = validateGameAction(payload?.action);
    if (!action) {
      ackError(cb, 'INVALID_PAYLOAD', 'Malformed game action.');
      return;
    }
    const room = manager.applyAction(auth.room.code, auth.seat.id, action);
    if (!room) {
      ackError(cb, 'INVALID_STATE', 'No active game in this room.');
      return;
    }
    ackOk(cb);
    broadcastRoom(room);
  });

  socket.on('send_emote', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:emote`, 6, 5_000)) {
      ackError(cb, 'RATE_LIMITED', 'Too many emotes.');
      return;
    }
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    const emote = validateEmotePayload(payload);
    if (!emote) {
      ackError(cb, 'INVALID_PAYLOAD', 'Invalid emote.');
      return;
    }
    io.to(auth.room.code).emit('emote_event', {
      playerId: auth.seat.id,
      emote,
      id: Date.now(),
    });
    ackOk(cb);
  });

  socket.on('send_chat', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:chat`, 5, 5_000)) {
      ackError(cb, 'RATE_LIMITED', 'Slow down on chat messages.');
      return;
    }
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    const chat = validateChatPayload(payload);
    if (!chat) {
      ackError(cb, 'INVALID_PAYLOAD', 'Message must be 1–140 characters.');
      return;
    }
    // Derive sender identity authoritatively from the bound seat
    io.to(auth.room.code).emit('chat_message', {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: auth.seat.id,
      playerName: auth.seat.name,
      text: chat.text,
      isQuick: chat.isQuick,
      timestamp: Date.now(),
    });
    ackOk(cb);
  });

  // WebRTC Peer-to-Peer Voice Signaling (sender derived from bound seat)
  socket.on('voice_signal', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:voice`, 40, 5_000)) {
      ackError(cb, 'RATE_LIMITED', 'Voice signaling rate limit exceeded.');
      return;
    }
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    const valid = validateVoiceSignalPayload(payload);
    if (!valid) {
      ackError(cb, 'INVALID_PAYLOAD', 'Invalid voice signal payload.');
      return;
    }
    const targetSeat = auth.room.seats.find(
      (s) => s.id === valid.targetId && !s.isAI && s.socketId
    );
    if (!targetSeat?.socketId) {
      ackError(cb, 'NOT_FOUND', 'Target player is not connected.');
      return;
    }
    io.to(targetSeat.socketId).emit('voice_signal', {
      fromId: auth.seat.id,
      signal: valid.signal,
    });
    ackOk(cb);
  });

  socket.on('voice_status', (payload, cb) => {
    if (!rateLimiter.allow(`${socket.id}:voice_status`, 10, 5_000)) {
      ackError(cb, 'RATE_LIMITED', 'Too many voice status updates.');
      return;
    }
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    io.to(auth.room.code).emit('voice_status', {
      playerId: auth.seat.id,
      active: Boolean(payload?.active),
      muted: Boolean(payload?.muted),
    });
    ackOk(cb);
  });

  socket.on('leave_room', (payload, cb) => {
    const auth = authorizeSocket(socket.id, payload?.code);
    if (!auth) {
      ackError(cb, 'UNAUTHORIZED', 'Not authorized for this room.');
      return;
    }
    socketBindings.delete(socket.id);
    socket.leave(auth.room.code);
    const updated = manager.leaveRoom(auth.room.code, auth.seat.id);
    logInfo('player_left', { code: auth.room.code, playerId: auth.seat.id });
    ackOk(cb);
    if (updated) broadcastRoom(updated);
  });

  socket.on('disconnect', () => {
    socketBindings.delete(socket.id);
    rateLimiter.clearPrefix(`${socket.id}:`);
    const result = manager.handleDisconnect(socket.id, (updatedRoom, code, expiredPlayerId) => {
      logInfo('reconnect_grace_expired', { code, playerId: expiredPlayerId });
      if (updatedRoom) broadcastRoom(updatedRoom);
    });
    if (result) {
      logInfo('player_disconnected', {
        code: result.roomCode,
        playerId: result.playerId,
        graceMs: RECONNECT_GRACE_MS,
      });
      if (result.room) broadcastRoom(result.room);
    }
  });
});

// Periodic cleanup of abandoned rooms
const cleanupInterval = setInterval(() => {
  const expired = manager.expireAbandonedRooms();
  if (expired.length > 0) {
    logInfo('abandoned_rooms_expired', { count: expired.length, codes: expired });
  }
}, 60_000);

function shutdown(signal: string) {
  logInfo('server_shutting_down', { signal });
  clearInterval(cleanupInterval);
  manager.clearAllTimers();
  io.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.listen(PORT, '0.0.0.0', () => {
  logInfo('server_listening', {
    port: PORT,
    corsOrigin: ALLOWED_ORIGINS,
    reconnectGraceMs: RECONNECT_GRACE_MS,
  });
});
