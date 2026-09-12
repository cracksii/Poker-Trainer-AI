import { createDeck } from './src/engine/card.ts';
import { evaluateHand, compareHands } from './src/engine/handEvaluator.ts';

const holeCards = [{rank: 'A', suit: 's'}, {rank: 'K', suit: 's'}];
const board = [
  {rank: 'Q', suit: 's'},
  {rank: 'J', suit: 's'},
  {rank: 'T', suit: 'd'},
  {rank: '2', suit: 'c'},
  {rank: '3', suit: 'h'}
];

console.time('River exact N=1 & N=2');
// 1. Get remaining 45 cards
let deck = createDeck().filter(c => 
  !holeCards.some(hc => hc.rank === c.rank && hc.suit === c.suit) &&
  !board.some(bc => bc.rank === c.rank && bc.suit === c.suit)
);

const myHand = evaluateHand([...holeCards, ...board]);

// 2. Generate all 990 hands and assign each a 64-bit mask (using BigInt)
const hands990 = [];
for (let i = 0; i < deck.length; i++) {
  for (let j = i + 1; j < deck.length; j++) {
    const c1 = deck[i];
    const c2 = deck[j];
    const mask = (1n << BigInt(i)) | (1n << BigInt(j));
    const oppHand = evaluateHand([c1, c2, ...board]);
    const cmp = compareHands(myHand, oppHand); // 1 = win, 0 = tie, -1 = loss
    hands990.push({ mask, cmp });
  }
}
console.timeLog('River exact N=1 & N=2', 'evaluated 990 hands');

// N = 1
let w1 = 0, t1 = 0;
for (const h of hands990) {
  if (h.cmp > 0) w1++;
  else if (h.cmp === 0) t1 += 0.5;
}
const eq1 = (w1 + t1) / hands990.length;

// N = 2
let total2 = 0;
let w2 = 0;
for (let i = 0; i < hands990.length; i++) {
  const h1 = hands990[i];
  for (let j = i + 1; j < hands990.length; j++) {
    const h2 = hands990[j];
    if ((h1.mask & h2.mask) === 0n) {
      total2++;
      if (h1.cmp > 0 && h2.cmp > 0) {
        w2++;
      } else if (h1.cmp >= 0 && h2.cmp >= 0) {
        // ties
        const tieCount = 1 + (h1.cmp === 0 ? 1 : 0) + (h2.cmp === 0 ? 1 : 0);
        w2 += 1 / tieCount;
      }
    }
  }
}
const eq2 = w2 / total2;

console.timeEnd('River exact N=1 & N=2');
console.log(`N=1 equity: ${(eq1 * 100).toFixed(2)}%`);
console.log(`N=2 equity: ${(eq2 * 100).toFixed(2)}%`);
