import { Card, ActionType } from '../types';
import { rankValue } from '../engine/card';

export interface PreflopHandInfo {
  notation: string;
  tier: number; // 1 (Premium) to 7 (Trash)
  category: string;
  description: string;
  score: number; // 0 - 100
  playableFrom: ('UTG' | 'MP' | 'CO' | 'BTN' | 'SB' | 'BB')[];
}

/**
 * Converts two cards into standard poker notation: e.g. "AA", "AKs", "AKo", "T9s", "72o"
 */
export function getHandNotation(card1: Card, card2: Card): { notation: string; isPair: boolean; isSuited: boolean } {
  const r1 = rankValue(card1.rank);
  const r2 = rankValue(card2.rank);

  const getRankChar = (val: number): string => {
    switch (val) {
      case 14: return 'A';
      case 13: return 'K';
      case 12: return 'Q';
      case 11: return 'J';
      case 10: return 'T';
      default: return val.toString();
    }
  };

  const high = Math.max(r1, r2);
  const low = Math.min(r1, r2);
  const isPair = r1 === r2;
  const isSuited = card1.suit === card2.suit;

  if (isPair) {
    return { notation: `${getRankChar(high)}${getRankChar(low)}`, isPair: true, isSuited: false };
  }

  const suffix = isSuited ? 's' : 'o';
  return { notation: `${getRankChar(high)}${getRankChar(low)}${suffix}`, isPair: false, isSuited };
}

/**
 * Complete standard starting hand matrix classifier (169 hand categories).
 */
export function classifyPreflopHand(card1: Card, card2: Card): PreflopHandInfo {
  const { notation, isPair, isSuited } = getHandNotation(card1, card2);
  const r1 = rankValue(card1.rank);
  const r2 = rankValue(card2.rank);
  const high = Math.max(r1, r2);
  const low = Math.min(r1, r2);
  const gap = high - low;

  // 1. POCKET PAIRS
  if (isPair) {
    if (high >= 13) {
      return {
        notation,
        tier: 1,
        category: 'Monster Pair',
        description: 'Elite premium pair. Always raise or 3-bet for maximum value.',
        score: high === 14 ? 100 : 95,
        playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    if (high >= 11) {
      return {
        notation,
        tier: 2,
        category: 'High Pair',
        description: 'Very strong pair. Open-raise from any position, 3-bet frequently.',
        score: high === 12 ? 90 : 85,
        playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    if (high >= 9) {
      return {
        notation,
        tier: 3,
        category: 'Middle Pair',
        description: 'Strong pair with high showdown and set-mining potential.',
        score: high === 10 ? 78 : 72,
        playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    if (high >= 6) {
      return {
        notation,
        tier: 4,
        category: 'Middle Pair',
        description: 'Solid pair for set mining; open-raise from MP+, call raises with good implied odds.',
        score: high >= 7 ? 65 : 58,
        playableFrom: ['MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    return {
      notation,
      tier: 5,
      category: 'Small Pair',
      description: 'Speculative set-mining hand. Profitable in late position or multiway pots.',
      score: 48,
      playableFrom: ['CO', 'BTN', 'SB', 'BB']
    };
  }

  // 2. SUITED HANDS
  if (isSuited) {
    // AKs
    if (high === 14 && low === 13) {
      return {
        notation,
        tier: 1,
        category: 'Premium Suited Broadway',
        description: 'Top tier holding. Raise and 3-bet aggressively from any position.',
        score: 96,
        playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    // AQs, AJs, KQs
    if ((high === 14 && low >= 11) || (high === 13 && low === 12)) {
      return {
        notation,
        tier: 2,
        category: 'Strong Suited Broadway',
        description: 'Strong suited cards. Raise from any position, easy defend.',
        score: high === 14 && low === 12 ? 88 : 82,
        playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    // ATs, KJs, QJs, JTs
    if ((high === 14 && low === 10) || (high === 13 && low === 11) || (high === 12 && low === 11) || (high === 11 && low === 10)) {
      return {
        notation,
        tier: 3,
        category: 'Suited Broadway / Connector',
        description: 'Excellent multiway playability. Standard open from early/middle position.',
        score: 75,
        playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    // Suited Aces (A9s - A2s), KTs, QTs, J9s, T9s, 98s
    if (high === 14 || (high === 13 && low === 10) || (high === 12 && low === 10) || (gap === 1 && high >= 9)) {
      return {
        notation,
        tier: 4,
        category: high === 14 ? 'Suited Ace' : 'Suited Connector',
        description: 'Nut-flush potential and straight draws. Profitable open from MP and late position.',
        score: 62,
        playableFrom: ['MP', 'CO', 'BTN', 'SB', 'BB']
      };
    }
    // Suited Connectors & Gappers (87s, 76s, 65s, 54s, 75s+, K9s, Q9s, J8s, T8s)
    const isSolidConnector = gap === 1 && high >= 5 && low >= 4;
    const isSolidGapper = gap === 2 && high >= 7 && low >= 5;
    if (isSolidConnector || isSolidGapper || (high === 13 && low === 9) || (high === 12 && low === 9)) {
      return {
        notation,
        tier: 5,
        category: 'Suited Speculative',
        description: 'Great implied odds. Excellent for stealing from CO/BTN and blind defense.',
        score: 50,
        playableFrom: ['CO', 'BTN', 'SB', 'BB']
      };
    }
    // Low suited cards (64s, 53s, K8s-K2s, Q8s-Q2s, small suited gappers)
    if (high >= 11 || (gap <= 3 && high >= 5)) {
      return {
        notation,
        tier: 6,
        category: 'Marginal Suited',
        description: 'Weak suited hand. Playable for steals on the Button, Small Blind vs BB, or cheap multiway flops.',
        score: 35,
        playableFrom: ['BTN', 'SB', 'BB']
      };
    }
    return {
      notation,
      tier: 7,
      category: 'Weak Suited Trash',
      description: 'Low uncoordinated suited cards. Fold in almost all situations.',
      score: 20,
      playableFrom: ['BB']
    };
  }

  // 3. OFFSUIT HANDS
  // AKo
  if (high === 14 && low === 13) {
    return {
      notation,
      tier: 1,
      category: 'Premium Offsuit Broadway',
      description: 'High card strength. Mandatory open-raise and 3-bet candidate.',
      score: 92,
      playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
    };
  }
  // AQo
  if (high === 14 && low === 12) {
    return {
      notation,
      tier: 2,
      category: 'Strong Offsuit Broadway',
      description: 'Dominating high card strength. Open from any position.',
      score: 84,
      playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
    };
  }
  // AJo, KQo
  if ((high === 14 && low === 11) || (high === 13 && low === 12)) {
    return {
      notation,
      tier: 3,
      category: 'Offsuit Broadway',
      description: 'Solid broadway cards. Standard open-raise from UTG/MP.',
      score: 72,
      playableFrom: ['UTG', 'MP', 'CO', 'BTN', 'SB', 'BB']
    };
  }
  // ATo, KJo, QJo
  if ((high === 14 && low === 10) || (high === 13 && low === 11) || (high === 12 && low === 11)) {
    return {
      notation,
      tier: 4,
      category: 'Offsuit Broadway',
      description: 'Decent broadway cards. Open from MP and late positions; fold to heavy 3-bets.',
      score: 58,
      playableFrom: ['MP', 'CO', 'BTN', 'SB', 'BB']
    };
  }
  // A9o-A7o, KTo, QTo, JTo
  if ((high === 14 && low >= 7) || (high === 13 && low === 10) || (high === 12 && low === 10) || (high === 11 && low === 10)) {
    return {
      notation,
      tier: 5,
      category: 'Marginal Offsuit Broadway',
      description: 'Playable primarily for late position steals (CO/BTN) and defending the Big Blind.',
      score: 42,
      playableFrom: ['CO', 'BTN', 'SB', 'BB']
    };
  }
  // A6o-A2o, K9o, Q9o, J9o, T9o, 98o
  if (high === 14 || (gap <= 1 && high >= 8) || (high >= 12 && low === 9)) {
    return {
      notation,
      tier: 6,
      category: 'Weak Offsuit Connector / Ace',
      description: 'Weak holding with reverse implied odds. Fold from early/mid positions.',
      score: 25,
      playableFrom: ['BTN', 'BB']
    };
  }

  // Pure Trash (72o, 83o, Q4o, J2o, T4o, etc.)
  return {
    notation,
    tier: 7,
    category: 'Trash Hand',
    description: 'Uncoordinated offsuit cards. Clear fold preflop unless checking for free in the Big Blind.',
    score: 10,
    playableFrom: ['BB']
  };
}

/**
 * Calculates position string ('UTG' | 'MP' | 'CO' | 'BTN' | 'SB' | 'BB')
 */
export function calculatePlayerPosition(
  dealerIndex: number,
  playerIndex: number,
  totalPlayers: number
): 'UTG' | 'MP' | 'CO' | 'BTN' | 'SB' | 'BB' {
  if (totalPlayers <= 2) {
    return playerIndex === dealerIndex ? 'BTN' : 'BB';
  }

  const offset = (playerIndex - dealerIndex + totalPlayers) % totalPlayers;

  if (offset === 0) return 'BTN';
  if (offset === 1) return 'SB';
  if (offset === 2) return 'BB';
  if (offset === 3) return totalPlayers >= 6 ? 'UTG' : 'MP';
  if (offset === totalPlayers - 1) return 'CO';

  return 'MP';
}

/**
 * Selects 2 cards from deck that form a top ~25% starting hand (Tier 1-4).
 * Returns [selectedHoleCards, remainingDeck].
 */
export function dealTopTierHoleCards(deck: Card[]): [Card[], Card[]] {
  // Try up to 100 random combinations from deck
  for (let attempt = 0; attempt < 100; attempt++) {
    const idx1 = Math.floor(Math.random() * deck.length);
    let idx2 = Math.floor(Math.random() * (deck.length - 1));
    if (idx2 >= idx1) idx2++;

    const card1 = deck[idx1];
    const card2 = deck[idx2];
    const info = classifyPreflopHand(card1, card2);

    // Top 25% corresponds to Tier 1, 2, 3, or 4
    if (info.tier <= 4) {
      const remaining = deck.filter((_, i) => i !== idx1 && i !== idx2);
      return [[card1, card2], remaining];
    }
  }

  // Fallback
  return [deck.slice(0, 2), deck.slice(2)];
}
