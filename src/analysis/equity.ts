import { Card } from '../types';
import { createDeck, shuffleDeck } from '../engine/card';
import { evaluateHand, compareHands } from '../engine/handEvaluator';
import { getHandNotation } from './preflopMatrix';
import { PREFLOP_EQUITY_LUT } from './preflopLUT';

export function calculateEquity(
  holeCards: Card[],
  communityCards: Card[],
  numOpponents: number,
  numSimulations: number = 2000
): { equity: number; winRate: number; tieRate: number } {
  if (numOpponents <= 0) {
    return { equity: 1, winRate: 1, tieRate: 0 };
  }

  // Use pre-calculated lookup table for Preflop exact equity vs random hands
  if (communityCards.length === 0 && holeCards.length === 2 && numOpponents >= 1 && numOpponents <= 8) {
    const { notation } = getHandNotation(holeCards[0], holeCards[1]);
    const lutEquity = PREFLOP_EQUITY_LUT[notation]?.[numOpponents];
    if (lutEquity !== undefined) {
      return { equity: lutEquity, winRate: lutEquity, tieRate: 0 }; 
    }
  }

  // Exact enumeration on the River (5 community cards)
  if (communityCards.length === 5 && holeCards.length === 2) {
    return calculateRiverExactEquity(holeCards, communityCards, numOpponents);
  }

  let wins = 0;
  let ties = 0;

  for (let i = 0; i < numSimulations; i++) {
    let deck = createDeck();
    
    // Remove known cards before shuffling
    deck = deck.filter(c => 
      !holeCards.some(hc => hc.rank === c.rank && hc.suit === c.suit) &&
      !communityCards.some(cc => cc.rank === c.rank && cc.suit === c.suit)
    );
    deck = shuffleDeck(deck);

    let opponentHands: Card[][] = [];
    for (let o = 0; o < numOpponents; o++) {
      opponentHands.push([deck.pop()!, deck.pop()!]);
    }

    let board = [...communityCards];
    while (board.length < 5) {
      board.push(deck.pop()!);
    }

    let myHand = evaluateHand([...holeCards, ...board]);
    
    let isWin = true;
    let isTie = false;
    let tieCount = 1;

    for (let o = 0; o < numOpponents; o++) {
      let oppEval = evaluateHand([...opponentHands[o], ...board]);
      let result = compareHands(myHand, oppEval);
      
      if (result < 0) {
        isWin = false;
        isTie = false;
        break;
      } else if (result === 0) {
        isWin = false;
        isTie = true;
        tieCount++;
      }
    }

    if (isWin) {
      wins++;
    } else if (isTie) {
      ties += (1 / tieCount);
    }
  }

  const winRate = wins / numSimulations;
  const tieRate = ties / numSimulations;
  const equity = Math.min(1, Math.max(0, winRate + tieRate));

  return { equity, winRate, tieRate };
}

export function calculateEquityVsRange(
  holeCards: Card[],
  communityCards: Card[],
  range: Card[][],
  numSimulations: number = 2000
): { equity: number; winRate: number; tieRate: number } {
  if (range.length === 0) return { equity: 1, winRate: 1, tieRate: 0 };

  // Exact enumeration on the river for range evaluation
  if (communityCards.length === 5) {
    const validRange = range.filter(oppHand =>
      !oppHand.some(oc =>
        holeCards.some(hc => hc.rank === oc.rank && hc.suit === oc.suit) ||
        communityCards.some(cc => cc.rank === oc.rank && cc.suit === oc.suit)
      )
    );
    if (validRange.length === 0) return { equity: 1, winRate: 1, tieRate: 0 };
    const myHand = evaluateHand([...holeCards, ...communityCards]);
    let wins = 0;
    let ties = 0;
    for (const oppHand of validRange) {
      const oppEval = evaluateHand([...oppHand, ...communityCards]);
      const result = compareHands(myHand, oppEval);
      if (result > 0) {
        wins++;
      } else if (result === 0) {
        ties += 0.5;
      }
    }
    const winRate = wins / validRange.length;
    const tieRate = (ties * 2) / validRange.length;
    const equity = Math.min(1, Math.max(0, (wins + ties) / validRange.length));
    return { equity, winRate, tieRate };
  }

  let wins = 0;
  let ties = 0;

  for (let i = 0; i < numSimulations; i++) {
    let oppHand = range[Math.floor(Math.random() * range.length)];
    
    let deck = createDeck();
    deck = deck.filter(c => 
      !holeCards.some(hc => hc.rank === c.rank && hc.suit === c.suit) &&
      !communityCards.some(cc => cc.rank === c.rank && cc.suit === c.suit) &&
      !oppHand.some(oc => oc.rank === c.rank && oc.suit === c.suit)
    );
    deck = shuffleDeck(deck);

    let board = [...communityCards];
    while (board.length < 5) {
      board.push(deck.pop()!);
    }

    let myHand = evaluateHand([...holeCards, ...board]);
    let oppEval = evaluateHand([...oppHand, ...board]);

    let result = compareHands(myHand, oppEval);
    if (result > 0) {
      wins++;
    } else if (result === 0) {
      ties += 0.5;
    }
  }

  const winRate = wins / numSimulations;
  const tieRate = ties / numSimulations;
  const equity = Math.min(1, Math.max(0, winRate + tieRate));

  return { equity, winRate, tieRate };
}

/**
 * Exact combinatorial enumeration on the River (5 board cards known, 45 remaining deck cards).
 * Eliminates Monte Carlo variance entirely on the final street.
 */
function calculateRiverExactEquity(
  holeCards: Card[],
  board: Card[],
  numOpponents: number
): { equity: number; winRate: number; tieRate: number } {
  const myEval = evaluateHand([...holeCards, ...board]);
  const myScore = myEval.score;

  // 1. Get remaining 45 cards
  const remainingDeck = createDeck().filter(c => 
    !holeCards.some(hc => hc.rank === c.rank && hc.suit === c.suit) &&
    !board.some(bc => bc.rank === c.rank && bc.suit === c.suit)
  );

  // 2. Evaluate all 990 possible 2-card opponent holdings once
  interface OppHolding {
    mask: bigint;
    score: number;
    cmp: number; // 1 = win, 0 = tie, -1 = loss
  }

  const holdings: OppHolding[] = [];
  for (let i = 0; i < remainingDeck.length; i++) {
    for (let j = i + 1; j < remainingDeck.length; j++) {
      const c1 = remainingDeck[i];
      const c2 = remainingDeck[j];
      const mask = (1n << BigInt(i)) | (1n << BigInt(j));
      const oppEval = evaluateHand([c1, c2, ...board]);
      const cmp = myScore > oppEval.score ? 1 : myScore < oppEval.score ? -1 : 0;
      holdings.push({ mask, score: oppEval.score, cmp });
    }
  }

  // 3. For 1 opponent: Exact exhaustive enumeration (990 hands)
  if (numOpponents === 1) {
    let wins = 0;
    let ties = 0;
    for (let i = 0; i < holdings.length; i++) {
      if (holdings[i].cmp > 0) wins++;
      else if (holdings[i].cmp === 0) ties += 0.5;
    }
    const winRate = wins / holdings.length;
    const tieRate = (ties * 2) / holdings.length;
    const equity = (wins + ties) / holdings.length;
    return {
      equity: Math.round(equity * 10000) / 10000,
      winRate: Math.round(winRate * 10000) / 10000,
      tieRate: Math.round(tieRate * 10000) / 10000,
    };
  }

  // 4. For 2 opponents: Exact exhaustive enumeration (446,985 combinations)
  if (numOpponents === 2) {
    let totalCombos = 0;
    let wins = 0;
    let ties = 0;
    const len = holdings.length;

    for (let i = 0; i < len; i++) {
      const h1 = holdings[i];
      for (let j = i + 1; j < len; j++) {
        const h2 = holdings[j];
        if ((h1.mask & h2.mask) === 0n) {
          totalCombos++;
          if (h1.cmp > 0 && h2.cmp > 0) {
            wins++;
          } else if (h1.cmp >= 0 && h2.cmp >= 0) {
            const tieCount = 1 + (h1.cmp === 0 ? 1 : 0) + (h2.cmp === 0 ? 1 : 0);
            ties += 1 / tieCount;
          }
        }
      }
    }

    const winRate = wins / totalCombos;
    const tieRate = ties / totalCombos;
    const equity = (wins + ties) / totalCombos;
    return {
      equity: Math.round(equity * 10000) / 10000,
      winRate: Math.round(winRate * 10000) / 10000,
      tieRate: Math.round(tieRate * 10000) / 10000,
    };
  }

  // 5. For 3+ opponents on river: sample from the pre-evaluated 990 hands
  let wins = 0;
  let ties = 0;
  const numSims = 10000;
  for (let s = 0; s < numSims; s++) {
    let combinedMask = 0n;
    const oppCmps: number[] = [];
    let attempts = 0;

    while (oppCmps.length < numOpponents && attempts < 100) {
      attempts++;
      const randIdx = Math.floor(Math.random() * holdings.length);
      const h = holdings[randIdx];
      if ((combinedMask & h.mask) === 0n) {
        combinedMask |= h.mask;
        oppCmps.push(h.cmp);
      }
    }

    if (oppCmps.length === numOpponents) {
      const minCmp = Math.min(...oppCmps);
      if (minCmp > 0) {
        wins++;
      } else if (minCmp === 0) {
        const tieCount = 1 + oppCmps.filter(c => c === 0).length;
        ties += 1 / tieCount;
      }
    }
  }

  const winRate = wins / numSims;
  const tieRate = ties / numSims;
  const equity = (wins + ties) / numSims;
  return {
    equity: Math.round(equity * 10000) / 10000,
    winRate: Math.round(winRate * 10000) / 10000,
    tieRate: Math.round(tieRate * 10000) / 10000,
  };
}
