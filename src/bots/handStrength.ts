import { Card, Rank, Suit } from '../types';
import { rankValue } from '../engine/card';

export interface PostflopEvaluation {
  madeHandStrength: number;
  drawStrength: number;
  hasFlushDraw: boolean;
  hasStraightDraw: boolean;
  hasOverpair: boolean;
  hasTopPair: boolean;
  hasOvercards: boolean;
  nutPotential: number;
  outs: number;
}

/**
 * Checks if two cards form a pair.
 */
export function isPair(card1: Card, card2: Card): boolean {
  return card1.rank === card2.rank;
}

/**
 * Checks if two cards are of the same suit.
 */
export function isSuited(card1: Card, card2: Card): boolean {
  return card1.suit === card2.suit;
}

/**
 * Classifies starting hands into tiers (1-8, where 1 is premium).
 */
export function getHandTier(card1: Card, card2: Card): number {
  const r1 = rankValue(card1.rank);
  const r2 = rankValue(card2.rank);

  const high = Math.max(r1, r2);
  const low = Math.min(r1, r2);
  const suited = isSuited(card1, card2);
  const pair = isPair(card1, card2);

  if (pair) {
    if (high >= 13) return 1; // AA, KK
    if (high >= 11) return 2; // QQ, JJ
    if (high === 10) return 3; // TT
    if (high === 9) return 4; // 99
    if (high >= 7) return 5; // 88, 77
    if (high >= 5) return 6; // 66, 55
    return 7; // 44, 33, 22
  }

  if (suited) {
    if (high === 14 && low === 13) return 2; // AKs
    if (high === 14 && (low === 12 || low === 11)) return 3; // AQs, AJs
    if ((high === 14 && low === 10) || (high === 13 && low >= 11)) return 4; // ATs, KQs, KJs
    if ((high === 14 && low <= 9) || (high === 13 && low === 10) || (high === 12 && low >= 10) || (high === 11 && low === 10)) return 5; // A9s-A2s, KTs, QJs, QTs, JTs
    if ((high <= 14 && low >= 2) && high - low === 1) return 6; // Connected suited
    return 7;
  }

  if (high === 14 && low === 13) return 3; // AKo
  if (high === 14 && low === 12) return 4; // AQo
  if (high === 14 && low >= 10) return 5; // AJo, ATo
  if (high === 13 && low >= 10) return 5; // KQo, KJo, KTo
  if (high === 12 && low >= 10) return 6; // QJo, QTo
  
  return 8; // Everything else
}

/**
 * Evaluates the post-flop strength of a hand.
 */
export function evaluatePostflopStrength(holeCards: Card[], communityCards: Card[]): PostflopEvaluation {
  if (communityCards.length === 0 || holeCards.length !== 2) {
    return {
      madeHandStrength: 0,
      drawStrength: 0,
      hasFlushDraw: false,
      hasStraightDraw: false,
      hasOverpair: false,
      hasTopPair: false,
      hasOvercards: false,
      nutPotential: 0,
      outs: 0
    };
  }

  const allCards = [...holeCards, ...communityCards];
  const holeRanks = holeCards.map(c => rankValue(c.rank)).sort((a, b) => b - a);
  const commRanks = communityCards.map(c => rankValue(c.rank)).sort((a, b) => b - a);
  
  const highHole = holeRanks[0];
  const lowHole = holeRanks[1];
  const highComm = commRanks.length > 0 ? commRanks[0] : 0;

  const pair = isPair(holeCards[0], holeCards[1]);
  const hasOverpair = pair && highHole > highComm;
  const hasTopPair = !pair && (highHole === highComm || lowHole === highComm);
  const hasOvercards = !pair && highHole > highComm && lowHole > highComm;

  // Flush Draw
  const suitCounts: Record<Suit, number> = { hearts: 0, diamonds: 0, clubs: 0, spades: 0 };
  allCards.forEach(c => suitCounts[c.suit]++);
  const maxSuitCount = Math.max(...Object.values(suitCounts));
  const hasFlushDraw = maxSuitCount === 4;
  const hasFlush = maxSuitCount >= 5;

  // Straight Draw (simplified)
  const uniqueRanks = Array.from(new Set(allCards.map(c => rankValue(c.rank)))).sort((a, b) => a - b);
  if (uniqueRanks.includes(14)) uniqueRanks.unshift(1); // Ace low
  
  let maxConsecutive = 1;
  let currentConsecutive = 1;
  for (let i = 1; i < uniqueRanks.length; i++) {
    if (uniqueRanks[i] === uniqueRanks[i - 1] + 1) {
      currentConsecutive++;
      maxConsecutive = Math.max(maxConsecutive, currentConsecutive);
    } else {
      currentConsecutive = 1;
    }
  }
  const hasStraightDraw = maxConsecutive === 4;
  const hasStraight = maxConsecutive >= 5;

  let outs = 0;
  if (hasFlushDraw) outs += 9;
  if (hasStraightDraw) outs += 8;
  if (hasOvercards) outs += 6;
  if (outs > 21) outs = 21; 

  let madeHandStrength = 0.1;
  if (hasTopPair) madeHandStrength = 0.4;
  if (hasOverpair) madeHandStrength = 0.55;
  if (hasStraight) madeHandStrength = 0.7;
  if (hasFlush) madeHandStrength = 0.8;
  
  return {
    madeHandStrength,
    drawStrength: outs / 46,
    hasFlushDraw,
    hasStraightDraw,
    hasOverpair,
    hasTopPair,
    hasOvercards,
    nutPotential: (hasFlushDraw && holeRanks.includes(14)) ? 0.9 : (hasFlushDraw || hasStraightDraw ? 0.5 : 0.1),
    outs
  };
}
