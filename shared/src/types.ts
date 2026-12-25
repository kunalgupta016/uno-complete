export type CardColor = 'red' | 'yellow' | 'green' | 'blue';
export type WildColor = 'wild';
export type AnyColor = CardColor | WildColor;

export type CardValue =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | 'skip'
  | 'reverse'
  | 'draw2'
  | 'wild'
  | 'wild4';

export interface Card {
  id: string;
  color: AnyColor;
  value: CardValue;
}

export type PlayMode = 'solo' | 'pass-and-play' | 'online';
export type AIDifficulty = 'casual' | 'smart' | 'ruthless';

export type CharacterModelId = 'maya' | 'alex' | 'leo' | 'zoe' | 'knight' | 'mage' | 'rogue' | 'barbarian';
export type HairStyle = 'short' | 'spiky' | 'bob' | 'bun' | 'curly' | 'cap';
export type OutfitStyle = 'hoodie' | 'jacket' | 'suit' | 'tee' | 'jersey';
export type AccessoryStyle = 'none' | 'glasses' | 'sunglasses' | 'headphones' | 'crown';
export type IdleStyle = 'relaxed' | 'energetic' | 'cool';

export interface CharacterConfig {
  modelId?: CharacterModelId;
  skinTone: string;
  hairStyle: HairStyle;
  hairColor: string;
  outfitStyle: OutfitStyle;
  outfitColor: string;
  accessory: AccessoryStyle;
  idleStyle: IdleStyle;
}

export const DEFAULT_CHARACTER: CharacterConfig = {
  modelId: 'maya',
  skinTone: '#f1c27d',
  hairStyle: 'short',
  hairColor: '#2c1e16',
  outfitStyle: 'hoodie',
  outfitColor: '#dc2626',
  accessory: 'none',
  idleStyle: 'relaxed',
};

export interface RulesConfig {
  /** Official default: false. Allow stacking +2 on +2 (and +4 on +4 if stackWild4 is true). */
  allowStacking: boolean;
  /** Allow +4 on +2 or +4 on +4 when stacking is enabled. */
  allowStackWild4: boolean;
  /** Official default: false. 7 swaps hand with chosen player, 0 rotates all hands. */
  sevenZeroRule: boolean;
  /** Official default: false. Keep drawing until a playable card is drawn. */
  drawToMatch: boolean;
  /** Official default: 500 (or 0 for single round quick match). */
  targetScore: number;
  /** Official default: true. Allow challenging a Wild Draw Four. */
  allowWild4Challenge: boolean;
}

export const DEFAULT_OFFICIAL_RULES: RulesConfig = {
  allowStacking: false,
  allowStackWild4: false,
  sevenZeroRule: false,
  drawToMatch: false,
  targetScore: 500,
  allowWild4Challenge: true,
};

export interface Player {
  id: string;
  name: string;
  avatar: string;
  character?: CharacterConfig;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  hand: Card[];
  score: number;
  calledUno: boolean;
  /** True if player is down to 1 card and hasn't called UNO yet (catchable!). */
  unoVulnerable: boolean;
  connected: boolean;
}

export interface SanitizedPlayer {
  id: string;
  name: string;
  avatar: string;
  character?: CharacterConfig;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  cardCount: number;
  /** Only populated for the viewing player */
  hand?: Card[];
  score: number;
  calledUno: boolean;
  unoVulnerable: boolean;
  connected: boolean;
}

export type TurnPhase =
  | 'playing'              // Normal turn: play a card or draw
  | 'drawn_choice'         // Player drew 1 playable card and must choose to play it or pass
  | 'choosing_color'       // Player played a Wild/+4 and must pick activeColor (or done atomically)
  | 'choosing_swap_target' // 7-0 house rule: player played a 7 and must pick who to swap with
  | 'wild4_challenge'      // Next player can Accept (+4) or Challenge the Wild +4
  | 'round_over'           // Round finished, showing points breakdown
  | 'match_over';          // Target score reached, overall winner crowned

export interface Wild4ChallengeState {
  offenderId: string;
  targetId: string;
  previousActiveColor: CardColor;
  /** Snapshot of offender's hand BEFORE playing Wild +4, used to verify legality. */
  offenderHadMatchingColor: boolean;
}

export type SanitizedWild4ChallengeState = Omit<
  Wild4ChallengeState,
  'offenderHadMatchingColor'
>;

export interface GameEventLog {
  id: string;
  timestamp: number;
  type:
    | 'play'
    | 'draw'
    | 'skip'
    | 'reverse'
    | 'uno'
    | 'catch'
    | 'challenge_win'
    | 'challenge_fail'
    | 'swap'
    | 'round_win'
    | 'system';
  message: string;
  playerId?: string;
  color?: CardColor;
}

export interface GameState {
  id: string;
  mode: PlayMode;
  rules: RulesConfig;
  players: Player[];
  currentPlayerIndex: number;
  direction: 1 | -1; // 1 = clockwise, -1 = counter-clockwise
  drawPile: Card[];
  discardPile: Card[];
  activeColor: CardColor;
  phase: TurnPhase;
  /** Card just drawn in 'drawn_choice' phase */
  pendingDrawnCardId: string | null;
  /** Cumulative draw penalty when stacking is enabled */
  pendingDrawCount: number;
  /** Active Wild +4 challenge prompt */
  wild4Challenge: Wild4ChallengeState | null;
  /** Round number (1-based) */
  roundNumber: number;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  lastRoundPoints: number;
  /** Recent action feed for UI */
  logs: GameEventLog[];
}

export interface SanitizedGameState
  extends Omit<GameState, 'players' | 'drawPile' | 'wild4Challenge'> {
  players: SanitizedPlayer[];
  drawPileCount: number;
  wild4Challenge: SanitizedWild4ChallengeState | null;
  viewerId: string;
}

export interface PlayerSetup {
  id: string;
  name: string;
  avatar: string;
  character?: CharacterConfig;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
}
