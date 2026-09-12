import { Card, HandEvaluation, HandRank } from '../types/index';
import { rankValue } from './card';

const RANK_NAMES: Record<HandRank, string> = {
  [HandRank.HIGH_CARD]: 'High Card',
  [HandRank.PAIR]: 'One Pair',
  [HandRank.TWO_PAIR]: 'Two Pair',
  [HandRank.THREE_OF_A_KIND]: 'Three of a Kind',
  [HandRank.STRAIGHT]: 'Straight',
  [HandRank.FLUSH]: 'Flush',
  [HandRank.FULL_HOUSE]: 'Full House',
  [HandRank.FOUR_OF_A_KIND]: 'Four of a Kind',
  [HandRank.STRAIGHT_FLUSH]: 'Straight Flush',
  [HandRank.ROYAL_FLUSH]: 'Royal Flush',
};

function getRankName(rank: HandRank): string {
    return RANK_NAMES[rank] || 'High Card';
}

function computeScore(handRank: HandRank, bestCards: Card[]): number {
    let score = handRank * 10000000000;
    let multiplier = 100000000;
    for (let i = 0; i < 5; i++) {
        let val = rankValue(bestCards[i].rank);
        // Handle low Ace in A-5 straight (wheel)
        if (handRank === HandRank.STRAIGHT && bestCards[i].rank === 'A' && i === 4) {
            val = 1;
        }
        score += val * multiplier;
        multiplier /= 100;
    }
    return score;
}

export function evaluateHand(cards: Card[]): HandEvaluation {
    if (cards.length < 5) throw new Error('Need at least 5 cards to evaluate');
    
    // sort cards by rank descending
    const sorted = [...cards].sort((a, b) => rankValue(b.rank) - rankValue(a.rank));
    
    // Group by rank and suit
    const ranks = new Map<number, Card[]>();
    const suits = new Map<string, Card[]>();
    
    for (const card of sorted) {
        const val = rankValue(card.rank);
        if (!ranks.has(val)) ranks.set(val, []);
        ranks.get(val)!.push(card);
        
        if (!suits.has(card.suit)) suits.set(card.suit, []);
        suits.get(card.suit)!.push(card);
    }
    
    const rankCounts = Array.from(ranks.entries()).sort((a, b) => {
        if (b[1].length !== a[1].length) return b[1].length - a[1].length;
        return b[0] - a[0]; // tie break on rank value
    });
    
    // Check for flush
    let flushCards: Card[] | null = null;
    for (const suitCards of Array.from(suits.values())) {
        if (suitCards.length >= 5) {
            flushCards = suitCards.slice(0, 5);
            break;
        }
    }
    
    // Check for straight
    function getStraight(cardList: Card[]): Card[] | null {
        const distinctRanks: Card[] = [];
        let currentRank = -1;
        for (const c of cardList) {
            const v = rankValue(c.rank);
            if (v !== currentRank) {
                distinctRanks.push(c);
                currentRank = v;
            }
        }
        
        // Handle Ace low (A-2-3-4-5)
        if (distinctRanks.length > 0 && rankValue(distinctRanks[0].rank) === 14) {
            distinctRanks.push({ rank: 'A', suit: distinctRanks[0].suit }); // Placeholder for value 1
        }
        
        for (let i = 0; i <= distinctRanks.length - 5; i++) {
            let isStraight = true;
            let val = rankValue(distinctRanks[i].rank);
            if (distinctRanks[i].rank === 'A' && i > 0) val = 1; 
            
            for (let j = 1; j < 5; j++) {
                let nextVal = rankValue(distinctRanks[i+j].rank);
                if (distinctRanks[i+j].rank === 'A' && (i+j) > 0) nextVal = 1;
                
                if (val - 1 !== nextVal) {
                    isStraight = false;
                    break;
                }
                val = nextVal;
            }
            
            if (isStraight) {
                return distinctRanks.slice(i, i + 5);
            }
        }
        return null;
    }
    
    const straightCards = getStraight(sorted);
    
    // Check straight flush
    if (flushCards) {
        // Must check all cards of the flush suit to see if there's a straight flush
        const suitFlushCards = suits.get(flushCards[0].suit)!; 
        const straightFlushCards = getStraight(suitFlushCards);
        if (straightFlushCards) {
            const isRoyal = rankValue(straightFlushCards[0].rank) === 14 && straightFlushCards[1].rank === 'K';
            const hr = isRoyal ? HandRank.ROYAL_FLUSH : HandRank.STRAIGHT_FLUSH;
            return {
                rank: hr,
                rankName: getRankName(hr),
                score: computeScore(hr, straightFlushCards),
                bestCards: straightFlushCards,
                kickers: straightFlushCards.map(c => rankValue(c.rank))
            };
        }
    }
    
    // Four of a kind
    if (rankCounts[0][1].length === 4) {
        const bestCards = [...rankCounts[0][1]];
        const kicker = rankCounts[1][1][0];
        bestCards.push(kicker);
        return {
            rank: HandRank.FOUR_OF_A_KIND,
            rankName: getRankName(HandRank.FOUR_OF_A_KIND),
            score: computeScore(HandRank.FOUR_OF_A_KIND, bestCards),
            bestCards,
            kickers: [rankValue(kicker.rank)]
        };
    }
    
    // Full house
    if (rankCounts[0][1].length === 3 && rankCounts.length > 1 && rankCounts[1][1].length >= 2) {
        const bestCards = [...rankCounts[0][1], ...rankCounts[1][1].slice(0, 2)];
        return {
            rank: HandRank.FULL_HOUSE,
            rankName: getRankName(HandRank.FULL_HOUSE),
            score: computeScore(HandRank.FULL_HOUSE, bestCards),
            bestCards,
            kickers: bestCards.map(c => rankValue(c.rank))
        };
    }
    
    // Flush
    if (flushCards) {
        return {
            rank: HandRank.FLUSH,
            rankName: getRankName(HandRank.FLUSH),
            score: computeScore(HandRank.FLUSH, flushCards),
            bestCards: flushCards,
            kickers: flushCards.map(c => rankValue(c.rank))
        };
    }
    
    // Straight
    if (straightCards) {
        return {
            rank: HandRank.STRAIGHT,
            rankName: getRankName(HandRank.STRAIGHT),
            score: computeScore(HandRank.STRAIGHT, straightCards),
            bestCards: straightCards,
            kickers: straightCards.map(c => rankValue(c.rank))
        };
    }
    
    // Three of a kind
    if (rankCounts[0][1].length === 3) {
        const bestCards = [...rankCounts[0][1]];
        const kickers: number[] = [];
        let k = 1;
        while (bestCards.length < 5) {
            bestCards.push(rankCounts[k][1][0]);
            kickers.push(rankValue(rankCounts[k][1][0].rank));
            k++;
        }
        return {
            rank: HandRank.THREE_OF_A_KIND,
            rankName: getRankName(HandRank.THREE_OF_A_KIND),
            score: computeScore(HandRank.THREE_OF_A_KIND, bestCards),
            bestCards,
            kickers
        };
    }
    
    // Two pair
    if (rankCounts[0][1].length === 2 && rankCounts[1][1].length === 2) {
        const bestCards = [...rankCounts[0][1], ...rankCounts[1][1]];
        const kicker = rankCounts[2][1][0];
        bestCards.push(kicker);
        return {
            rank: HandRank.TWO_PAIR,
            rankName: getRankName(HandRank.TWO_PAIR),
            score: computeScore(HandRank.TWO_PAIR, bestCards),
            bestCards,
            kickers: [rankValue(kicker.rank)]
        };
    }
    
    // Pair
    if (rankCounts[0][1].length === 2) {
        const bestCards = [...rankCounts[0][1]];
        const kickers: number[] = [];
        let k = 1;
        while (bestCards.length < 5) {
            bestCards.push(rankCounts[k][1][0]);
            kickers.push(rankValue(rankCounts[k][1][0].rank));
            k++;
        }
        return {
            rank: HandRank.PAIR,
            rankName: getRankName(HandRank.PAIR),
            score: computeScore(HandRank.PAIR, bestCards),
            bestCards,
            kickers
        };
    }
    
    // High card
    const bestCards = sorted.slice(0, 5);
    return {
        rank: HandRank.HIGH_CARD,
        rankName: getRankName(HandRank.HIGH_CARD),
        score: computeScore(HandRank.HIGH_CARD, bestCards),
        bestCards,
        kickers: bestCards.map(c => rankValue(c.rank))
    };
}

export function compareHands(a: HandEvaluation, b: HandEvaluation): number {
    if (a.score > b.score) return 1;
    if (a.score < b.score) return -1;
    return 0;
}
