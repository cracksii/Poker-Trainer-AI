import { Card, Street, HandRank, Rank, Suit } from '../types';
import { createDeck, rankValue, cardToString, suitSymbol } from '../engine/card';
import { evaluateHand, compareHands } from '../engine/handEvaluator';

export interface OutCard {
  card: Card;
  reason: string;
}

export interface OutCategory {
  name: string;
  outsCount: number;
  description: string;
  cards: Card[];
}

export interface HandStructureAnalysis {
  madeHandTitle: string;
  madeHandRank: HandRank;
  madeHandTier: string;
  hasDraw: boolean;
  totalOuts: number;
  outCategories: OutCategory[];
  outCards: OutCard[];
  ruleOfThumbEquity: number;
  ruleOfThumbExplanation: string;
  betSizingRationale: string;
}

/**
 * Detailed qualitative evaluation of a player's hand structure, made hand,
 * drawing outs (with exact cards), Rule of 2 & 4 mental math, and bet sizing rationale.
 */
export function analyzeHandStructure(
  holeCards: Card[],
  communityCards: Card[],
  street: Street,
  potSize: number,
  toCall: number
): HandStructureAnalysis {
  if (holeCards.length !== 2) {
    return {
      madeHandTitle: 'Unknown Hand',
      madeHandRank: HandRank.HIGH_CARD,
      madeHandTier: 'Starting Hand',
      hasDraw: false,
      totalOuts: 0,
      outCategories: [],
      outCards: [],
      ruleOfThumbEquity: 0,
      ruleOfThumbExplanation: 'Preflop: Starthand-Matrix & Position maßgebend.',
      betSizingRationale: 'Standard Open-Raise: 2.5x - 3.5x Big Blind.'
    };
  }

  if (communityCards.length === 0) {
    return {
      madeHandTitle: 'Preflop Holding',
      madeHandRank: HandRank.HIGH_CARD,
      madeHandTier: 'Preflop Range',
      hasDraw: false,
      totalOuts: 0,
      outCategories: [],
      outCards: [],
      ruleOfThumbEquity: 0,
      ruleOfThumbExplanation: 'Preflop: Starthand-Matrix & Position maßgebend.',
      betSizingRationale: 'Preflop Sizing: 2.5x - 3x BB Open-Raise, 3-Bet auf 3x - 4x des vorherigen Raises.'
    };
  }

  const allCards = [...holeCards, ...communityCards];
  const currentHandEval = evaluateHand(allCards);
  const holeRanks = holeCards.map(c => rankValue(c.rank)).sort((a, b) => b - a);
  const commRanks = communityCards.map(c => rankValue(c.rank)).sort((a, b) => b - a);
  const highestComm = commRanks[0] || 0;
  const isPocketPair = holeCards[0].rank === holeCards[1].rank;

  // 1. Made Hand Title & Tier Description
  let madeHandTitle = currentHandEval.rankName;
  let madeHandTier = 'Marginal Hand';

  const holeCardMatchesBoard = communityCards.some(cc => 
    cc.rank === holeCards[0].rank || cc.rank === holeCards[1].rank
  );
  const boardHasPair = communityCards.some((c1, idx) => 
    communityCards.slice(idx + 1).some(c2 => c2.rank === c1.rank)
  );

  let playerPersonalRank = currentHandEval.rank;

  if (currentHandEval.rank === HandRank.PAIR) {
    if (isPocketPair) {
      if (holeRanks[0] > highestComm) {
        madeHandTitle = `Overpair (${holeCards[0].rank}${holeCards[0].rank})`;
        madeHandTier = 'Sehr starke Made-Hand';
      } else if (holeRanks[0] > commRanks[commRanks.length - 1]) {
        madeHandTitle = `Middle Pocket Pair (${holeCards[0].rank}${holeCards[0].rank})`;
        madeHandTier = 'Mittlere Made-Hand / Showdown-Value';
      } else {
        madeHandTitle = `Underpair (${holeCards[0].rank}${holeCards[0].rank})`;
        madeHandTier = 'Schwache Made-Hand';
      }
    } else if (holeCardMatchesBoard) {
      if (holeRanks[0] === highestComm) {
        const kickerRank = holeRanks[1];
        const kickerName = kickerRank >= 13 ? 'Top Kicker' : kickerRank >= 10 ? 'Gutem Kicker' : 'Schwachem Kicker';
        madeHandTitle = `Top Pair (Paar ${holeCards.find(c => rankValue(c.rank) === highestComm)?.rank} mit ${kickerName})`;
        madeHandTier = kickerRank >= 12 ? 'Starke Made-Hand' : 'Mittlere Made-Hand';
      } else if (holeRanks[1] === highestComm) {
        madeHandTitle = `Top Pair (Schwacher Kicker)`;
        madeHandTier = 'Mittlere Made-Hand';
      } else if (holeRanks.includes(commRanks[1])) {
        madeHandTitle = `Middle / Second Pair`;
        madeHandTier = 'Showdown-Value / Mittlere Hand';
      } else {
        madeHandTitle = `Bottom Pair`;
        madeHandTier = 'Schwache Made-Hand';
      }
    } else {
      // The pair is entirely on the board! Player only holds High Card
      playerPersonalRank = HandRank.HIGH_CARD;
      madeHandTitle = `Gepairtes Board (${currentHandEval.rankName}) - Nur High Card`;
      madeHandTier = 'Keine eigene Made-Hand';
    }
  } else if (currentHandEval.rank === HandRank.TWO_PAIR) {
    const pairedHoleCardsCount = holeCards.filter(hc => communityCards.some(cc => cc.rank === hc.rank)).length;
    if (pairedHoleCardsCount === 0 && !isPocketPair) {
      // Both pairs are on the board
      playerPersonalRank = HandRank.HIGH_CARD;
      madeHandTitle = `Board Two Pair - Nur High Card`;
      madeHandTier = 'Keine eigene Made-Hand';
    } else if (pairedHoleCardsCount === 1 && !isPocketPair) {
      madeHandTitle = `Two Pair (Board-Paar + Hole-Card-Paar)`;
      madeHandTier = 'Mittlere Hand';
    } else {
      madeHandTitle = `Two Pair (${currentHandEval.rankName})`;
      madeHandTier = 'Sehr starke Hand (Value Bet / Raise)';
    }
  } else if (currentHandEval.rank === HandRank.THREE_OF_A_KIND) {
    const matchingHoleCard = holeCards.some(hc => communityCards.some(cc => cc.rank === hc.rank));
    if (!isPocketPair && !matchingHoleCard) {
      // Board has trips
      playerPersonalRank = HandRank.HIGH_CARD;
      madeHandTitle = `Board Trips - Nur High Card`;
      madeHandTier = 'Keine eigene Made-Hand';
    } else {
      madeHandTitle = isPocketPair ? `Set (Drilling mit Pocket Pair)` : `Trips (Drilling)`;
      madeHandTier = 'Monster-Hand (Hoher Value)';
    }
  } else if (currentHandEval.rank >= HandRank.STRAIGHT) {
    madeHandTitle = currentHandEval.rankName;
    madeHandTier = 'Monster-Hand (Nut-Potenzial)';
  } else if (currentHandEval.rank === HandRank.HIGH_CARD) {
    if (holeRanks[0] > highestComm && holeRanks[1] > highestComm) {
      madeHandTitle = `High Card mit 2 Overcards (${holeCards[0].rank}${holeCards[1].rank})`;
      madeHandTier = 'Keine Made-Hand (Draw / Overcard Outs)';
    } else if (holeRanks[0] > highestComm) {
      madeHandTitle = `High Card mit 1 Overcard (${holeCards[0].rank})`;
      madeHandTier = 'Keine Made-Hand';
    } else {
      madeHandTitle = `High Card (${currentHandEval.rankName})`;
      madeHandTier = 'Trash / Bluff-Kandidat';
    }
  }

  // 2. Exact Card-by-Card Outs Calculation
  const fullDeck = createDeck();
  const remainingDeck = fullDeck.filter(c =>
    !holeCards.some(hc => hc.rank === c.rank && hc.suit === c.suit) &&
    !communityCards.some(cc => cc.rank === c.rank && cc.suit === c.suit)
  );

  const straightOuts: Card[] = [];
  const flushOuts: Card[] = [];
  const setTripsOuts: Card[] = [];
  const twoPairOuts: Card[] = [];
  const topPairOvercardOuts: Card[] = [];
  const fullHouseOuts: Card[] = [];

  const allOutCardsMap = new Map<string, { card: Card; reasons: string[] }>();

  // Check every remaining card in the deck
  for (const nextCard of remainingDeck) {
    const simulatedCards = [...allCards, nextCard];
    const newEval = evaluateHand(simulatedCards);

    if (compareHands(newEval, currentHandEval) > 0) {
      const cardKey = cardToString(nextCard);
      const reasons: string[] = [];

      // An Out must actually involve the player's hole cards in the winning 5-card hand!
      const usesHoleCard = newEval.bestCards.some(bc => 
        holeCards.some(hc => hc.rank === bc.rank && hc.suit === bc.suit)
      );
      if (!usesHoleCard) continue;

      // Flush improvement: Player must hold a card of that flush suit
      if (newEval.rank === HandRank.FLUSH || newEval.rank === HandRank.STRAIGHT_FLUSH || newEval.rank === HandRank.ROYAL_FLUSH) {
        if (currentHandEval.rank < HandRank.FLUSH) {
          const playerHasFlushSuit = holeCards.some(hc => hc.suit === nextCard.suit);
          if (playerHasFlushSuit) {
            flushOuts.push(nextCard);
            reasons.push('Flush');
          }
        }
      }
      // Straight improvement: Must use at least one hole card
      else if (newEval.rank === HandRank.STRAIGHT) {
        if (currentHandEval.rank < HandRank.STRAIGHT) {
          straightOuts.push(nextCard);
          reasons.push('Straight');
        }
      }
      // Full House / Quads: Only if player already held a genuine made hand using hole cards
      else if (newEval.rank === HandRank.FULL_HOUSE || newEval.rank === HandRank.FOUR_OF_A_KIND) {
        if (currentHandEval.rank < HandRank.FULL_HOUSE && playerPersonalRank >= HandRank.TWO_PAIR) {
          fullHouseOuts.push(nextCard);
          reasons.push('Full House');
        }
      }
      // Three of a Kind / Set:
      else if (newEval.rank === HandRank.THREE_OF_A_KIND) {
        if (currentHandEval.rank < HandRank.THREE_OF_A_KIND) {
          // Set (pocket pair) or Trips (matching hole card)
          const playerHoldsRank = holeCards.some(hc => hc.rank === nextCard.rank);
          if (playerHoldsRank) {
            setTripsOuts.push(nextCard);
            reasons.push(isPocketPair ? 'Set' : 'Trips');
          }
        }
      }
      // Two Pair:
      else if (newEval.rank === HandRank.TWO_PAIR) {
        if (currentHandEval.rank < HandRank.TWO_PAIR) {
          // Only valid if the nextCard actually pairs with a hole card
          const nextCardPairsHoleCard = holeCards.some(hc => hc.rank === nextCard.rank);
          if (nextCardPairsHoleCard) {
            twoPairOuts.push(nextCard);
            reasons.push('Two Pair');
          }
        }
      }
      // Top Pair from Overcard:
      else if (newEval.rank === HandRank.PAIR) {
        if (currentHandEval.rank < HandRank.PAIR && rankValue(nextCard.rank) > highestComm) {
          const nextCardPairsHoleCard = holeCards.some(hc => hc.rank === nextCard.rank);
          if (nextCardPairsHoleCard) {
            topPairOvercardOuts.push(nextCard);
            reasons.push('Top Pair (Overcard)');
          }
        }
      }

      if (reasons.length > 0) {
        allOutCardsMap.set(cardKey, { card: nextCard, reasons });
      }
    }
  }

  const outCategories: OutCategory[] = [];

  if (flushOuts.length > 0) {
    outCategories.push({
      name: flushOuts.length >= 8 ? 'Flush Draw' : 'Backdoor / Runner Flush Out',
      outsCount: flushOuts.length,
      description: `${flushOuts.length} Outs auf einen fertigen Flush`,
      cards: flushOuts
    });
  }

  if (straightOuts.length > 0) {
    const isOESD = straightOuts.length >= 8;
    const isDoubleGutshot = straightOuts.length === 8 && !isOESD;
    const name = isOESD ? 'Open-Ended Straight Draw (OESD)' : isDoubleGutshot ? 'Double Gutshot Straight Draw' : 'Gutshot Straight Draw';
    outCategories.push({
      name,
      outsCount: straightOuts.length,
      description: `${straightOuts.length} Outs auf eine fertige Straight`,
      cards: straightOuts
    });
  }

  if (fullHouseOuts.length > 0) {
    outCategories.push({
      name: 'Full House Draw',
      outsCount: fullHouseOuts.length,
      description: `${fullHouseOuts.length} Outs auf ein Full House`,
      cards: fullHouseOuts
    });
  }

  if (setTripsOuts.length > 0) {
    outCategories.push({
      name: isPocketPair ? 'Set Outs (Pocket Pair)' : 'Trips Outs',
      outsCount: setTripsOuts.length,
      description: `${setTripsOuts.length} Outs auf Drilling (Three of a Kind)`,
      cards: setTripsOuts
    });
  }

  if (twoPairOuts.length > 0) {
    outCategories.push({
      name: 'Two Pair Improvement Outs',
      outsCount: twoPairOuts.length,
      description: `${twoPairOuts.length} Outs auf Two Pair`,
      cards: twoPairOuts
    });
  }

  if (topPairOvercardOuts.length > 0) {
    outCategories.push({
      name: 'Overcard Outs (Top Pair)',
      outsCount: topPairOvercardOuts.length,
      description: `${topPairOvercardOuts.length} Overcard Outs auf Top Pair`,
      cards: topPairOvercardOuts
    });
  }

  const outCards: OutCard[] = Array.from(allOutCardsMap.values()).map(({ card, reasons }) => ({
    card,
    reason: reasons.join(' & ')
  }));

  const totalOuts = outCards.length;
  const hasDraw = totalOuts > 0;

  // 3. Rule of 2 and 4 (Mental Calculation / Kontrollergebnis)
  let ruleOfThumbEquity = 0;
  let ruleOfThumbExplanation = '';

  if (street === 'flop') {
    // 4er-Regel: 2 Karten ausstehend (Turn + River)
    // Bei > 8 Outs Korrekturformel: Outs * 4 - (Outs - 8)
    const rawPct = totalOuts > 8 ? (totalOuts * 4 - (totalOuts - 8)) : (totalOuts * 4);
    ruleOfThumbEquity = Math.min(1, Math.max(0, rawPct / 100));
    ruleOfThumbExplanation = `4er-Regel (Flop → River): ${totalOuts} Outs × 4 ≈ ${(ruleOfThumbEquity * 100).toFixed(0)}% Draw-Wahrscheinlichkeit.`;
  } else if (street === 'turn') {
    // 2er-Regel: 1 Karte ausstehend (River)
    // Formel: Outs * 2 + 1%
    const rawPct = totalOuts * 2 + 1;
    ruleOfThumbEquity = Math.min(1, Math.max(0, rawPct / 100));
    ruleOfThumbExplanation = `2er-Regel (Turn → River): ${totalOuts} Outs × 2 + 1% ≈ ${(ruleOfThumbEquity * 100).toFixed(0)}% Draw-Wahrscheinlichkeit.`;
  } else {
    ruleOfThumbEquity = currentHandEval.rank >= HandRank.PAIR ? 0.75 : 0.15;
    ruleOfThumbExplanation = 'River: Keine weiteren Karten mehr (Showdown-Entscheidung).';
  }

  // 4. Bet Sizing Rationale
  let betSizingRationale = '';
  const isWetBoard = flushOuts.length >= 8 || straightOuts.length >= 8 || communityCards.length >= 4;

  if (street === 'river') {
    // River: No draws remain to protect against!
    if (currentHandEval.rank >= HandRank.TWO_PAIR) {
      betSizingRationale = 'River Value Bet (65% - 75% Pot): Maximaler Value von schlechteren fertigen Händen im Showdown extrahieren (keine verbleibenden Draws).';
    } else if (currentHandEval.rank === HandRank.PAIR) {
      betSizingRationale = 'River Thin Value / Pot Control (33% - 50% Pot): Dünner Value gegen schwächere Paare; schützt davor, von besseren Händen hoch gecallt zu werden.';
    } else {
      betSizingRationale = 'River Bluff / Check (0% - 33% Pot): Auf dem River gibt es keine Draws mehr. Entweder als gezielter Bluff setzen oder kostenlos show-downen.';
    }
  } else {
    // Flop & Turn (Draws exist)
    if (currentHandEval.rank >= HandRank.TWO_PAIR) {
      if (isWetBoard) {
        betSizingRationale = 'Größere Bet (66% - 75% Pot) empfohlen: Schutz gegen gegnerische Draws auf koordiniertem Board und Value von schwächeren Made-Hands.';
      } else {
        betSizingRationale = 'Standard Value Bet (50% - 60% Pot): Solide Bet-Größe, um von mittleren Händen gecallt zu werden.';
      }
    } else if (currentHandEval.rank === HandRank.PAIR) {
      if (isPocketPair && holeRanks[0] > highestComm) {
        betSizingRationale = isWetBoard
          ? 'Protection Bet (60% - 66% Pot): Overpair schützen und gegnerischen Draws schlechte Odds geben.'
          : 'Standard Value Bet (50% Pot): Overpair für Value setzen.';
      } else {
        betSizingRationale = 'Small Bet / Pot Control (33% - 50% Pot): Range-Advantage nutzen oder günstig den Pot kontrollieren.';
      }
    } else if (hasDraw && totalOuts >= 8) {
      betSizingRationale = 'Semi-Bluff Bet (50% - 66% Pot): Aggressiv spielen mit starkem Draw. Gewinnt den Pot sofort durch Fold Equity oder hat 8+ Outs als Absicherung!';
    } else {
      betSizingRationale = 'Check / Kleine Probe-Bet (25% - 33% Pot): Auf trockenen Boards genügt 1/3 Pot für Fold Equity; bei Gegenwehr günstig aufgeben.';
    }
  }

  return {
    madeHandTitle,
    madeHandRank: playerPersonalRank,
    madeHandTier,
    hasDraw,
    totalOuts,
    outCategories,
    outCards,
    ruleOfThumbEquity,
    ruleOfThumbExplanation,
    betSizingRationale
  };
}
