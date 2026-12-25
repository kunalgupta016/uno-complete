import { io, Socket } from 'socket.io-client';

export interface RealtimeClient {
  connected: boolean;
  on: (event: string, listener: (...args: any[]) => void) => void;
  off: (event: string, listener: (...args: any[]) => void) => void;
  emit: (event: string, payload?: any, cb?: (res: any) => void) => void;
  disconnect: () => void;
}

class WorkerWebSocketClient implements RealtimeClient {
  connected = false;
  private baseHttpUrl: string;
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<(...args: any[]) => void>>();
  private pendingAcks = new Map<number, (res: any) => void>();
  private seq = 1;
  private manualDisconnect = false;
  private activeRoomCode: string | null = null;
  private activePlayerId: string | null = null;
  private reconnectTimer: number | null = null;

  constructor(baseHttpUrl: string) {
    this.baseHttpUrl = baseHttpUrl.replace(/\/+$/, '');
  }

  on(event: string, listener: (...args: any[]) => void) {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
  }

  off(event: string, listener: (...args: any[]) => void) {
    this.listeners.get(event)?.delete(listener);
  }

  private dispatch(event: string, ...args: any[]) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(...args);
      } catch {
        // Isolate listener errors
      }
    }
  }

  private closeCurrentSocket() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.onerror = null;
      try {
        old.close();
      } catch {
        // Ignore
      }
    }
    this.connected = false;
  }

  private openRoomWebSocket(code: string, playerId: string): Promise<void> {
    this.closeCurrentSocket();
    this.manualDisconnect = false;
    this.activeRoomCode = code.toUpperCase();
    this.activePlayerId = playerId;

    const wsBase = this.baseHttpUrl.replace(/^http/i, 'ws');
    const url = `${wsBase}/ws?code=${encodeURIComponent(this.activeRoomCode)}&playerId=${encodeURIComponent(playerId)}`;

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      let settled = false;

      ws.onopen = () => {
        this.connected = true;
        this.dispatch('connect');
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg: { ackId?: number; event?: string; data?: any };
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (msg.ackId !== undefined) {
          const cb = this.pendingAcks.get(msg.ackId);
          if (cb) {
            this.pendingAcks.delete(msg.ackId);
            cb(msg.data);
          }
          return;
        }
        if (msg.event) {
          this.dispatch(msg.event, msg.data);
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('WebSocket connection failed'));
        }
      };

      ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        for (const cb of this.pendingAcks.values()) {
          cb({ ok: false, error: 'Connection closed' });
        }
        this.pendingAcks.clear();
        if (wasConnected) {
          this.dispatch('disconnect');
        }
        if (!this.manualDisconnect && this.activeRoomCode && this.activePlayerId) {
          const rc = this.activeRoomCode;
          const pid = this.activePlayerId;
          this.reconnectTimer = window.setTimeout(() => {
            this.openRoomWebSocket(rc, pid).catch(() => {});
          }, 1500);
        }
      };
    });
  }

  private sendWs(event: string, payload: any, cb?: (res: any) => void) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      cb?.({ ok: false, error: 'Not connected to room server.' });
      return;
    }
    const id = this.seq++;
    if (cb) {
      this.pendingAcks.set(id, cb);
    }
    this.ws.send(JSON.stringify({ id, event, payload }));
  }

  emit(event: string, payload: any = {}, cb?: (res: any) => void) {
    if (event === 'create_room' || event === 'find_public_match') {
      fetch(`${this.baseHttpUrl}/api/${event}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then((r) => r.json())
        .then(async (res) => {
          if (!res?.ok || !res?.code) {
            cb?.({ ok: false, error: res?.error || 'Could not create room' });
            return;
          }
          await this.openRoomWebSocket(res.code, payload.playerId);
          this.sendWs('join_room', { ...payload, code: res.code }, cb);
        })
        .catch(() => {
          cb?.({ ok: false, error: 'Unable to reach multiplayer server.' });
        });
      return;
    }

    if (event === 'join_room') {
      const code = String(payload?.code || '').trim().toUpperCase();
      if (!code || !payload?.playerId) {
        cb?.({ ok: false, error: 'Room code and player identity required.' });
        return;
      }
      if (
        this.ws &&
        this.ws.readyState === WebSocket.OPEN &&
        this.activeRoomCode === code
      ) {
        this.sendWs('join_room', { ...payload, code }, cb);
        return;
      }
      this.openRoomWebSocket(code, payload.playerId)
        .then(() => {
          this.sendWs('join_room', { ...payload, code }, cb);
        })
        .catch(() => {
          cb?.({ ok: false, error: 'Room not found or server unreachable.' });
        });
      return;
    }

    if (event === 'leave_room') {
      this.manualDisconnect = true;
      this.activeRoomCode = null;
      this.sendWs(event, payload, cb);
      return;
    }

    this.sendWs(event, payload, cb);
  }

  disconnect() {
    this.manualDisconnect = true;
    this.activeRoomCode = null;
    this.activePlayerId = null;
    this.closeCurrentSocket();
  }
}

export function createRealtimeClient(serverUrl: string): RealtimeClient {
  const useWorkerWs =
    import.meta.env.VITE_WS_MODE === 'worker' ||
    /\.workers\.dev/i.test(serverUrl);

  if (useWorkerWs) {
    return new WorkerWebSocketClient(serverUrl);
  }

  const socket: Socket = io(serverUrl, {
    transports: ['websocket', 'polling'],
    reconnection: true,
  });
  return socket;
}
