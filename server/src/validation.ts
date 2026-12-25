import { AIDifficulty, CardColor, CharacterConfig, RulesConfig } from '@uno/shared';

const VALID_COLORS: ReadonlySet<string> = new Set(['red', 'yellow', 'green', 'blue']);
const VALID_DIFFICULTIES: ReadonlySet<string> = new Set(['casual', 'smart', 'ruthless']);
const VALID_SIGNAL_TYPES: ReadonlySet<string> = new Set(['offer', 'answer', 'ice']);

export type ValidatedAction =
  | { type: 'play_card'; cardId: string; chosenColor?: CardColor }
  | { type: 'draw_card' }
  | { type: 'pass_drawn' }
  | { type: 'choose_starting_color'; color: CardColor }
  | { type: 'choose_swap_target'; targetId: string }
  | { type: 'respond_wild4'; challenge: boolean }
  | { type: 'call_uno' }
  | { type: 'catch_uno'; targetId: string }
  | { type: 'next_round' };

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isNonEmptyString(val: unknown, maxLen: number): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

export function validateRoomCode(code: unknown): string | null {
  if (typeof code !== 'string') return null;
  const trimmed = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,10}$/.test(trimmed)) return null;
  return trimmed;
}

export function sanitizeCharacterConfig(raw: unknown): CharacterConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const pickStr = (v: unknown, fallback: string, max = 24) =>
    typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : fallback;

  return {
    modelId: pickStr(raw.modelId, 'maya', 20) as CharacterConfig['modelId'],
    skinTone: pickStr(raw.skinTone, '#f1c27d', 20),
    hairStyle: pickStr(raw.hairStyle, 'short', 20) as CharacterConfig['hairStyle'],
    hairColor: pickStr(raw.hairColor, '#2c1e16', 20),
    outfitStyle: pickStr(raw.outfitStyle, 'hoodie', 20) as CharacterConfig['outfitStyle'],
    outfitColor: pickStr(raw.outfitColor, '#dc2626', 20),
    accessory: pickStr(raw.accessory, 'none', 20) as CharacterConfig['accessory'],
    idleStyle: pickStr(raw.idleStyle, 'relaxed', 20) as CharacterConfig['idleStyle'],
  };
}

export function validatePlayerIdentity(payload: unknown): {
  playerId: string;
  name: string;
  avatar: string;
  character?: CharacterConfig;
} | null {
  if (!isRecord(payload)) return null;
  if (!isNonEmptyString(payload.playerId, 64)) return null;
  if (!isNonEmptyString(payload.name, 40)) return null;

  const cleanName = payload.name.trim().slice(0, 18);
  if (!cleanName) return null;

  const avatar =
    typeof payload.avatar === 'string' && payload.avatar.trim().length > 0 && payload.avatar.length <= 24
      ? payload.avatar.trim()
      : 'fox';

  return {
    playerId: payload.playerId.trim(),
    name: cleanName,
    avatar,
    character: sanitizeCharacterConfig(payload.character),
  };
}

export function validateDifficulty(val: unknown): AIDifficulty {
  if (typeof val === 'string' && VALID_DIFFICULTIES.has(val)) {
    return val as AIDifficulty;
  }
  return 'smart';
}

export function validateRulesPatch(raw: unknown): Partial<RulesConfig> | null {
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

export function validateGameAction(raw: unknown): ValidatedAction | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') return null;

  switch (raw.type) {
    case 'play_card': {
      if (!isNonEmptyString(raw.cardId, 64)) return null;
      if (raw.chosenColor !== undefined) {
        if (typeof raw.chosenColor !== 'string' || !VALID_COLORS.has(raw.chosenColor)) {
          return null;
        }
        return {
          type: 'play_card',
          cardId: raw.cardId.trim(),
          chosenColor: raw.chosenColor as CardColor,
        };
      }
      return { type: 'play_card', cardId: raw.cardId.trim() };
    }
    case 'draw_card':
    case 'pass_drawn':
    case 'call_uno':
    case 'next_round':
      return { type: raw.type };
    case 'choose_starting_color':
      if (typeof raw.color !== 'string' || !VALID_COLORS.has(raw.color)) return null;
      return { type: 'choose_starting_color', color: raw.color as CardColor };
    case 'choose_swap_target':
      if (!isNonEmptyString(raw.targetId, 64)) return null;
      return { type: 'choose_swap_target', targetId: raw.targetId.trim() };
    case 'respond_wild4':
      if (typeof raw.challenge !== 'boolean') return null;
      return { type: 'respond_wild4', challenge: raw.challenge };
    case 'catch_uno':
      if (!isNonEmptyString(raw.targetId, 64)) return null;
      return { type: 'catch_uno', targetId: raw.targetId.trim() };
    default:
      return null;
  }
}

export function validateChatPayload(raw: unknown): { text: string; isQuick: boolean } | null {
  if (!isRecord(raw) || typeof raw.text !== 'string') return null;
  const trimmed = raw.text.trim();
  if (!trimmed || trimmed.length > 140) return null;
  return { text: trimmed, isQuick: Boolean(raw.isQuick) };
}

export function validateEmotePayload(raw: unknown): string | null {
  if (!isRecord(raw) || !isNonEmptyString(raw.emote, 16)) return null;
  return raw.emote.trim();
}

export function validateVoiceSignalPayload(raw: unknown): {
  targetId: string;
  signal: { type: string; sdp?: unknown; candidate?: unknown };
} | null {
  if (!isRecord(raw)) return null;
  if (!isNonEmptyString(raw.targetId, 64)) return null;
  if (!isRecord(raw.signal) || typeof raw.signal.type !== 'string') return null;
  if (!VALID_SIGNAL_TYPES.has(raw.signal.type)) return null;

  // Guard against oversized signaling payloads
  const approxSize = JSON.stringify(raw.signal).length;
  if (approxSize > 16384) return null;

  return {
    targetId: raw.targetId.trim(),
    signal: {
      type: raw.signal.type,
      sdp: raw.signal.sdp,
      candidate: raw.signal.candidate,
    },
  };
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  allow(key: string, maxRequests: number, windowMs: number, now = Date.now()): boolean {
    const cutoff = now - windowMs;
    const timestamps = this.buckets.get(key) ?? [];
    const recent = timestamps.filter((t) => t > cutoff);
    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      return false;
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return true;
  }

  clearPrefix(prefix: string) {
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) {
        this.buckets.delete(key);
      }
    }
  }
}
