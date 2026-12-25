import { Card, CardColor, CardValue } from './types.js';

export const CARD_COLORS: CardColor[] = ['red', 'yellow', 'green', 'blue'];

/**
 * Generates an official 108-card Mattel UNO deck:
 * - For each of 4 colors: one '0', two each of '1'-'9', two each of 'skip', 'reverse', 'draw2' (25 × 4 = 100)
 * - 4 'wild' + 4 'wild4' (8)
 * Total = 108 cards.
 */
export function createOfficialDeck(): Card[] {
  const deck: Card[] = [];
  let seq = 0;

  const pushCard = (color: Card['color'], value: CardValue, count: number) => {
    for (let i = 0; i < count; i++) {
      seq += 1;
      deck.push({
        id: `c_${seq}_${color}_${value}`,
        color,
        value,
      });
    }
  };

  for (const color of CARD_COLORS) {
    pushCard(color, '0', 1);
    const doubles: CardValue[] = [
      '1', '2', '3', '4', '5', '6', '7', '8', '9',
      'skip', 'reverse', 'draw2',
    ];
    for (const val of doubles) {
      pushCard(color, val, 2);
    }
  }

  pushCard('wild', 'wild', 4);
  pushCard('wild', 'wild4', 4);

  return deck;
}

/**
 * Unbiased Fisher-Yates shuffle.
 */
export function shuffleDeck<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Official Mattel card point values for end-of-round scoring.
 */
export function getCardPoints(card: Card): number {
  if (card.value === 'wild' || card.value === 'wild4') return 50;
  if (card.value === 'skip' || card.value === 'reverse' || card.value === 'draw2') return 20;
  return parseInt(card.value, 10) || 0;
}

export function calculateHandPoints(hand: Card[]): number {
  return hand.reduce((sum, c) => sum + getCardPoints(c), 0);
}
